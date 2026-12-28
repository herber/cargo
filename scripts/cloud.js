// npm run cloud <project ref> <region>
// Points Cargo at the Supabase project you deployed to, by writing
// src/cloud.json. The address in it is public. The region is where the database
// is: each request asks it several things, so the function has to run next to it.
const fs = require('fs');
const path = require('path');

const ref = process.argv[2] || '';
if (!/^[a-z]{20}$/.test(ref)) throw new Error('Add the reference of your Supabase project, 20 letters.');
const region = process.argv[3] || '';
if (!/^[a-z]{2}-[a-z]+-\d$/.test(region))
  throw new Error('Add the region of the project too, like eu-west-1.');
const url = `https://${ref}.supabase.co/functions/v1/cargo`;
fs.writeFileSync(
  path.join(__dirname, '..', 'src', 'cloud.json'),
  `${JSON.stringify({ url, region }, null, 2)}\n`
);
console.log(`Cargo now uses ${url}`);
