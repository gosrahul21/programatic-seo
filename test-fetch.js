async function main() {
  const r = await fetch('https://www.post-bridge.com/sitemap-0.xml');
  console.log("STATUS:", r.status);
  const text = await r.text();
  console.log("HTML:", text.substring(0, 500));
}
main();
