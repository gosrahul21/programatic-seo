const jwt = require('jsonwebtoken');

const token = jwt.sign({ userId: 'some-user-id' }, 'your-secret-key');

async function main() {
  const url = 'http://localhost:3000/api/projects/2f02414c-819d-477b-9541-514e0da8f88b/competitors/b7ca4c23-0d45-4c31-b9dd-b3b3999e9ac1/search-blogs';
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Authorization': `Bearer ${token}` } });
    const text = await res.text();
    console.log("Status:", res.status);
    console.log("Response:", text);
  } catch (err) {
    console.error("Error:", err);
  }
}
main();
