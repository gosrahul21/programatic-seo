import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'fallback_secret_for_local_dev';
const token = jwt.sign({ userId: 'test_user' }, JWT_SECRET, { expiresIn: '1h' });

async function testApi() {
  console.log('Sending request to /api/generate...');
  try {
    const res = await fetch('http://localhost:3000/api/generate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({
        projectId: 'test_proj_api',
        competitorUrl: 'https://blog.hubspot.com/marketing/social-media-strategy',
        imageStyle: 'photorealistic',
        imageProvider: 'gemini'
      })
    });
    const data = await res.json();
    console.log('Response:', res.status, data);
  } catch (error) {
    console.error('Fetch error:', error);
  }
}

testApi();
