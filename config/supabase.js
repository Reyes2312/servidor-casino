
const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = process.env.SUPABASE_URL || 'https://lyqoguvvbocnpgpkwstm.supabase.co';
const supabaseKey = process.env.SUPABASE_SERVICE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx5cW9ndXZ2Ym9jbnBncGt3c3RtIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc2MTQzMDU4OCwiZXhwIjoyMDc3MDA2NTg4fQ.-R3tvWEQEzhJ1EQc5_oBa4CFOE6fvKU3iiJM_VSxTc0';

if (!supabaseUrl || !supabaseKey) {
  console.error('❌ Faltan las variables de entorno de Supabase');
  console.error('SUPABASE_URL:', supabaseUrl ? '✅ Configurada' : '❌ Faltante');
  console.error('SUPABASE_SERVICE_KEY:', supabaseKey ? '✅ Configurada' : '❌ Faltante');
}

const supabase = createClient(supabaseUrl, supabaseKey);

supabase.from('usuarios').select('count', { count: 'exact', head: true })
  .then(({ error }) => {
    if (error) {
      console.error('❌ Error conectando a Supabase:', error.message);
    } else {
      console.log('✅ Conectado a Supabase correctamente');
    }
  })
  .catch(err => {
    console.error('❌ Error en conexión Supabase:', err.message);
  });

module.exports = supabase;