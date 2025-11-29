const express = require('express');
const router = express.Router();
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const supabase = require('../config/supabase');

router.post('/create-payment-intent', async (req, res) => {
  try {
    const { amount, currency = 'mxn', userId, packageId, packageName, coins } = req.body;

    if (!amount || amount <= 0) {
      return res.status(400).json({ error: 'Monto inválido' });
    }

    if (!userId) {
      return res.status(400).json({ error: 'User ID es requerido' });
    }

    const { data: user, error: userError } = await supabase
      .from('usuarios')
      .select('id')
      .eq('id', userId)
      .single();

    if (userError || !user) {
      return res.status(400).json({ error: 'Usuario no encontrado' });
    }

    const paymentIntent = await stripe.paymentIntents.create({
      amount: Math.round(amount * 100),
      currency,
      automatic_payment_methods: {
        enabled: true,
      },
      metadata: {
        userId: userId,
        packageId: packageId || 'unknown',
        packageName: packageName || 'unknown',
        coins: coins || 'unknown',
        app: 'maneki-casino'
      }
    });

    console.log('✅ Payment Intent creado:', paymentIntent.id, 'para usuario:', userId);

    res.json({
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
      amount: amount,
      status: 'created'
    });
  } catch (error) {
    console.error('❌ Error creating payment intent:', error);
    res.status(500).json({ 
      error: 'Error al crear el intento de pago',
      details: error.message 
    });
  }
});


router.post('/confirm-payment', async (req, res) => {
  try {
    const { paymentIntentId, userId, coins, packageName, packageId } = req.body;

    if (!paymentIntentId || !userId) {
      return res.status(400).json({ error: 'paymentIntentId y userId son requeridos' });
    }


    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);

    console.log('🔍 Payment Intent Status:', paymentIntent.status);

    if (paymentIntent.status === 'succeeded') {
      const { data: currentUserCoins, error: balanceError } = await supabase
        .from('user_coins')
        .select('maneki_coins')
        .eq('user_id', userId)
        .single();

      let currentBalance = 0;
      
      if (balanceError && balanceError.code === 'PGRST116') {
        currentBalance = 1000;
        const { error: insertError } = await supabase
          .from('user_coins')
          .insert([
            {
              user_id: userId,
              maneki_coins: currentBalance,
              tickets: 0,
              last_updated: new Date().toISOString()
            }
          ]);

        if (insertError) {
          console.error('❌ Error creando usuario en user_coins:', insertError);
          throw insertError;
        }
      } else {
        currentBalance = currentUserCoins?.maneki_coins || 1000;
      }

      const coinsToAdd = parseInt(coins) || 0;
      const newBalance = currentBalance + coinsToAdd;

      const { error: updateError } = await supabase
        .from('user_coins')
        .update({ 
          maneki_coins: newBalance,
          last_updated: new Date().toISOString()
        })
        .eq('user_id', userId);

      if (updateError) {
        console.error('❌ Error actualizando saldo:', updateError);
        throw updateError;
      }


      const { data: transaction, error: transactionError } = await supabase
        .from('transactions')
        .insert([
          {
            id: require('crypto').randomUUID(), 
            user_id: userId, 
            amount: coinsToAdd, 
            type: 'stripe_deposit', 
            description: `Compra de ${coinsToAdd} coins - ${packageName}`, 
            balance_after: newBalance, 
            mensaje: `Pago completado via Stripe - ID: ${paymentIntentId}`, 
            user_dest: userId, 
            created_at: new Date().toISOString() 
          }
        ])
        .select()
        .single();

      if (transactionError) {
        console.error('❌ Error registrando transacción:', transactionError);
        throw new Error('No se pudo registrar la transacción: ' + transactionError.message);
      }

      console.log(`✅ Pago COMPLETADO - User: ${userId}, Coins: +${coinsToAdd}, Nuevo balance: ${newBalance}`);

      res.json({ 
        success: true, 
        message: 'Pago confirmado y coins agregadas exitosamente',
        coinsAdded: coinsToAdd,
        transactionId: transaction.id,
        packageName: packageName,
        newBalance: newBalance,
        timestamp: new Date().toISOString()
      });
    } else {
      await supabase
        .from('transactions')
        .insert([
          {
            id: require('crypto').randomUUID(),
            user_id: userId,
            amount: 0,
            type: 'stripe_failed',
            description: `Intento de compra fallido - ${packageName}`,
            balance_after: currentBalance || 0,
            mensaje: `Pago fallido - Estado: ${paymentIntent.status}`,
            user_dest: userId,
            created_at: new Date().toISOString()
          }
        ]);

      res.status(400).json({ 
        success: false, 
        error: 'Pago no completado',
        status: paymentIntent.status 
      });
    }
  } catch (error) {
    console.error('❌ Error confirmando pago:', error);
    
    try {
      await supabase
        .from('transactions')
        .insert([
          {
            id: require('crypto').randomUUID(),
            user_id: req.body.userId,
            amount: 0,
            type: 'stripe_error',
            description: `Error en compra - ${req.body.packageName || 'unknown'}`,
            balance_after: 0,
            mensaje: `Error: ${error.message}`,
            user_dest: req.body.userId,
            created_at: new Date().toISOString()
          }
        ]);
    } catch (dbError) {
      console.error('❌ Error registrando transacción fallida:', dbError);
    }

    res.status(500).json({ 
      error: 'Error al confirmar el pago',
      details: error.message 
    });
  }
});


router.get('/user-balance/:userId', async (req, res) => {
  try {
    const { userId } = req.params;

    const { data: userCoins, error } = await supabase
      .from('user_coins')
      .select('maneki_coins')
      .eq('user_id', userId)
      .single();

    if (error && error.code !== 'PGRST116') {
      throw error;
    }

    res.json({ 
      balance: userCoins?.maneki_coins || 1000,
      userId: userId 
    });
  } catch (error) {
    console.error('❌ Error obteniendo balance:', error);
    res.status(500).json({ error: error.message });
  }
});


router.get('/user-transactions/:userId', async (req, res) => {
  try {
    const { userId } = req.params;

    const { data: transactions, error } = await supabase
      .from('transactions')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(20);

    if (error) throw error;

    res.json(transactions || []);
  } catch (error) {
    console.error('❌ Error obteniendo transacciones:', error);
    res.status(500).json({ error: error.message });
  }
});


router.get('/coin-packages', (req, res) => {
  const coinPackages = [
    {
      id: 1,
      coins: 500,
      price: 200.0,
      name: "Paquete Económico",
      tag: "ECONÓMICO",
      description: "Perfecto para empezar"
    },
    {
      id: 2,
      coins: 1200,
      price: 500.0,
      name: "Paquete Popular",
      popular: true,
      tag: "MÁS POPULAR",
      description: "Mejor relación calidad-precio"
    },
    {
      id: 3,
      coins: 6000,
      price: 2000.0,
      name: "Paquete Premium",
      tag: "PREMIUM",
      description: "Para jugadores avanzados"
    },
    {
      id: 4,
      coins: 15000,
      price: 5000.0,
      name: "Paquete Máximo Valor",
      tag: "MAXIMO VALOR",
      description: "Máximo ahorro por moneda"
    }
  ];

  res.json(coinPackages);
});


module.exports = router;