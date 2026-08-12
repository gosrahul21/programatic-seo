async function run() {
  const BASE_URL = 'http://localhost:3000/api';

  console.log('1. Logging in...');
  const loginRes = await fetch(`${BASE_URL}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'password123' })
  });
  const loginData = await loginRes.json() as any;
  const token = loginData.token;
  console.log('Login successful. Token:', token.substring(0, 20) + '...');

  console.log('\n2. Creating a Project...');
  const projRes = await fetch(`${BASE_URL}/projects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({ name: 'TrueMind Labs Blog', domain: 'truemindlabs.com', description: 'AI Consulting' })
  });
  const projData = await projRes.json() as any;
  const projectId = projData.id;
  console.log('Project created:', projData);

  console.log('\n3. Adding a Competitor to the Project...');
  const compRes = await fetch(`${BASE_URL}/projects/${projectId}/competitors`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({ domain: 'hubspot.com/marketing' })
  });
  console.log('Competitor added:', await compRes.json());

  console.log('\n4. Getting Topics for the Project...');
  const topicsRes = await fetch(`${BASE_URL}/projects/${projectId}/topics`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  const topics = await topicsRes.json() as any[];
  console.log(`Found ${topics.length} topics.`);

  if (topics.length > 0) {
    console.log('\n5. Generating blog for first topic...');
    const genRes = await fetch(`${BASE_URL}/topics/${topics[0].id}/generate`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    console.log('Generate response:', await genRes.json());
  } else {
    console.log('\nNo topics yet. The background worker will generate them shortly if new blogs are found.');
  }
}

run().catch(console.error);
