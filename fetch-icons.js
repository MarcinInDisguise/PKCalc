const https = require('https');
const fs = require('fs');
const path = require('path');

// Extract species IDs from the data file
const speciesContent = fs.readFileSync('./src/js/data/dex/species.js', 'utf8');
const ids = [...speciesContent.matchAll(/^    (\w+): \{/gm)].map(m => m[1]);

const BASE_URL = 'https://pkcalc.anastarawneh.com/img/dex/icon/species';
const OUT_DIR = './src/img/dex/icon/species';

fs.mkdirSync(OUT_DIR, { recursive: true });

function download(id) {
  return new Promise((resolve) => {
    const url = `${BASE_URL}/${id}.png`;
    const dest = path.join(OUT_DIR, `${id}.png`);

    if (fs.existsSync(dest)) {
      process.stdout.write(`skip ${id}\n`);
      return resolve();
    }

    const file = fs.createWriteStream(dest);
    https.get(url, (res) => {
      if (res.statusCode !== 200) {
        file.close();
        fs.unlinkSync(dest);
        process.stdout.write(`miss ${id} (${res.statusCode})\n`);
        return resolve();
      }
      res.pipe(file);
      file.on('finish', () => {
        file.close();
        process.stdout.write(`done ${id}\n`);
        resolve();
      });
    }).on('error', (err) => {
      file.close();
      if (fs.existsSync(dest)) fs.unlinkSync(dest);
      process.stdout.write(`err  ${id}: ${err.message}\n`);
      resolve();
    });
  });
}

async function run() {
  console.log(`Fetching ${ids.length} species icons...`);
  // Run in batches of 10 to avoid hammering the server
  for (let i = 0; i < ids.length; i += 10) {
    await Promise.all(ids.slice(i, i + 10).map(download));
  }
  console.log('Done.');
}

run();
