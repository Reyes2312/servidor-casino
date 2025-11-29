const express = require('express');
const cors = require('cors');
require('dotenv').config(); 


const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);

const app = express();
const PORT = process.env.PORT || 4243;


console.log('🔑 Stripe Key:', process.env.STRIPE_SECRET_KEY ? '✅ CARGADA' : '❌ FALTANTE');
console.log('🚀 Stripe inicializado:', stripe ? '✅' : '❌');

app.use((req, res, next) => {
  res.setHeader('ngrok-skip-browser-warning', 'true');
  next();
});

app.use(cors({
  origin: '*',
  credentials: true
}));


app.use(express.json());


app.get('/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    message: 'Servidor Stripe funcionando con ngrok',
    ngrok_url: 'https://semimanneristic-flurried-carolann.ngrok-free.dev',
    timestamp: new Date().toISOString()
  });
});


app.post('/create-payment-intent', async (req, res) => {
  try {
    console.log('📨 Body recibido:', req.body);

    const { amount, currency = 'mxn', userId, packageId, packageName, coins } = req.body;


    if (!amount || amount <= 0) {
      return res.status(400).json({ error: 'Monto inválido o faltante' });
    }

    if (!userId) {
      return res.status(400).json({ error: 'User ID es requerido' });
    }

    console.log('🔄 Creando Payment Intent para usuario:', userId, 'Monto:', amount);

    const paymentIntent = await stripe.paymentIntents.create({
      amount: Math.round(amount * 100),
      currency,
      automatic_payment_methods: { enabled: true },
      metadata: { 
        userId, 
        packageId: packageId || 'unknown', 
        packageName: packageName || 'unknown', 
        coins: coins || 'unknown', 
        app: 'maneki-casino' 
      }
    });

    console.log('✅ Payment Intent creado:', paymentIntent.id);

    res.json({
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
      amount: amount,
      status: 'created'
    });

  } catch (error) {
    console.error('❌ Error creando payment intent:', error);
    res.status(500).json({ 
      error: 'Error al crear el intento de pago',
      details: error.message 
    });
  }
});

app.post('/confirm-payment', async (req, res) => {
  try {
    console.log('📨 Confirm-payment body:', req.body);

    const { paymentIntentId, userId, coins, packageName } = req.body;

    if (!paymentIntentId || !userId) {
      return res.status(400).json({ 
        success: false, 
        error: 'paymentIntentId y userId son requeridos' 
      });
    }

    console.log('🔍 Verificando pago:', paymentIntentId, 'Usuario:', userId);

    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);

    console.log('🔍 Estado del pago:', paymentIntent.status);

    if (paymentIntent.status === 'succeeded') {
      console.log(`✅ Pago EXITOSO - User: ${userId}, +${coins} coins`);
      
      res.json({ 
        success: true, 
        message: '¡Pago exitoso!',
        coinsAdded: coins,
        packageName: packageName,
        transactionId: paymentIntentId,
        timestamp: new Date().toISOString()
      });
    } else {
      console.log(`❌ Pago no completado - Estado: ${paymentIntent.status}`);
      
      res.status(400).json({ 
        success: false, 
        error: 'Pago no completado',
        status: paymentIntent.status 
      });
    }
  } catch (error) {
    console.error('❌ Error confirmando pago:', error);
    res.status(500).json({ 
      success: false,
      error: 'Error al confirmar el pago',
      details: error.message 
    });
  }
});


app.post('/webhook', express.raw({type: 'application/json'}), (req, res) => {
  const sig = req.headers['stripe-signature'];
  
  try {
    const event = stripe.webhooks.constructEvent(
      req.body, 
      sig, 
      process.env.STRIPE_WEBHOOK_SECRET
    );

    console.log('📨 Webhook recibido:', event.type);
    
    res.json({received: true});
  } catch (err) {
    console.log('❌ Webhook error:', err.message);
    res.status(400).send(`Webhook Error: ${err.message}`);
  }
});


app.listen(PORT, () => {
  console.log(`🚀 Servidor corriendo en puerto ${PORT}`);
  console.log(`🌐 Ngrok URL: https://semimanneristic-flurried-carolann.ngrok-free.dev`);
  console.log(`❤️  Health check: https://semimanneristic-flurried-carolann.ngrok-free.dev/health`);
});