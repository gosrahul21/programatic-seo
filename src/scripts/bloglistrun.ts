import { fetchBlogList } from "./blogListSearch.js";

const domain = process.argv[2] || "postiz.com";

console.log(`Discovering blog list for: ${domain}\n`);

const result = await fetchBlogList(domain);

console.log("Method used   :", result.method);
console.log("Source        :", result.source);
console.log("Total found   :", result.count);
console.log("\nFirst 10 URLs:");
result.urls.slice(0, 10).forEach((u, i) => console.log(`  ${i + 1}. ${u}`));