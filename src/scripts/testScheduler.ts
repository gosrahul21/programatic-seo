async function test() {
  const BASE_URL = 'http://localhost:3000/api';

  console.log('1. Logging in...');
  const loginRes = await fetch(`${BASE_URL}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'password123' })
  });
  const loginData = await loginRes.json() as { token: string };
  const token = loginData.token;
  console.log('Login successful. Token:', token.substring(0, 20) + '...');

  console.log('2. Adding competitor...');
  const addRes = await fetch(`${BASE_URL}/competitors`, {
    method: 'POST',
    headers: { 
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({ domain: 'postiz.com' }) // Using a known domain
  });
  console.log('Add competitor response:', await addRes.json());

  console.log('3. Updating settings to run every minute...');
  const setRes = await fetch(`${BASE_URL}/settings`, {
    method: 'POST',
    headers: { 
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({ cronExpression: '* * * * *' })
  });
  console.log('Update settings response:', await setRes.json());

  console.log('\nAll done! The server should now trigger the worker within the next 60 seconds.');
}

test().catch(console.error);
