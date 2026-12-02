import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = 'https://raw.githubusercontent.com/lassedtu/playground-95/3ff485bc5cf44d6557051f8492ea5e0eb11450e7/src/programs/three-four-go/assets/skies/';
const backgrounds = new URL('./game/assets/skies/', import.meta.url);
const layers = {
  'beach-day/layer-1.webp': 'e642372ef441a232d084221762e92e39a54ddd1c5b70eaac63e637b502845f23',
  'beach-day/layer-2.webp': 'ecfd50a23c24652a921f54be9a8c399d652dd378f1fbd68a9a958c26e5bb2c24',
  'beach-day/layer-3.webp': 'ead1c212874f66a95cfc547ea7354249388952ca4c43425f788e96a79d0db9da',
  'beach-day/layer-4.webp': 'f66564193159a709af4609ee2b029b776faa49c70e337550720fbc69dfba0df1',
  'hill-climb/layer-1.webp': '7557a655061e61d019c9955256f720e7d6030b52ca3202b767b549661a9526d9',
  'hill-climb/layer-2.webp': '6c784fae5e168afcf1d7c8e3a454a6c5dcbcf19b9ddead2aa776e4be1e9e3b30',
  'hill-climb/layer-3.webp': 'f30fce3aaad13e6d51605a3c062a85328bf128afc62c50e2913f7e313ecec9ac',
  'westico/layer-1.webp': '5a5db0d8926b8161084c0d882418a38ca8255e5ff01a2d55be057f9d7a2431cb',
  'westico/layer-2.webp': 'aa7bd4a6f11182ca354e8369095f031a5a9e6195bb8fb6cb4194ab8968b0bd2c',
  'westico/layer-3.webp': '5c1f4f36bb69a03a3efd0a3ed43c025d018f34611e8ed8e34308f549ead19957',
  'winterland/layer-1.webp': 'e2b2b9a6d76bdcb0c698fd556683fd374c349eddce33db2bba8aeb4590310df7',
  'winterland/layer-2.webp': '824df5313e3ba9275ac7c230d1d402abd13cbdaf093e86ddea289b489158366d',
  'winterland/layer-3.webp': '79138fd3e1eec8b57da42536207bd2f5bf52cb5016f927546095f136fc2bd767',
};

function verify(bytes, path, digest) {
  if (createHash('sha256').update(bytes).digest('hex') !== digest) {
    throw new Error('Unexpected 3-4-Go! background checksum: ' + path);
  }
}

for (const [path, digest] of Object.entries(layers)) {
  const file = new URL(path, backgrounds);
  const existing = await readFile(file).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (existing) {
    verify(existing, path, digest);
    continue;
  }
  const response = await fetch(source + path, { redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Could not download ${path}: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  verify(bytes, path, digest);
  await mkdir(dirname(fileURLToPath(file)), { recursive: true });
  await writeFile(file, bytes);
}
