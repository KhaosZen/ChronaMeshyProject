#!/usr/bin/env node
// 资源瘦身：npm run optimize（可以只传几个文件：node tools/optimize-assets.mjs assets/sofa.glb）
//   1. 天台远景的高精度楼（*Hi.glb，每栋 10–23 万面）：简化到约 1/3 面数 —— 120 米外看不出差别，天台少画几十万个三角形
//   2. 手里拿的小物件、小植物：贴图缩到 512（显存省 3/4；它们在屏幕上从来不会超过几百像素）
//   3. 所有模型：EXT_meshopt_compression 压缩几何（下载体积大约减半；载入时由 MeshoptDecoder 解开）
// 原地改写；已经压过的文件（带 EXT_meshopt_compression）会跳过，所以可以反复运行
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, meshopt, textureCompress, prune, dedup } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SMALL = new Set(['lamp', 'photo', 'radio', 'machine', 'housekey', 'can', 'pendant', 'slippers', 'potCracked', 'wallClock', 'telescope',
  'plantClump', 'ivyClump', 'flowerClump', 'housePlant', 'debrisCrate', 'roofBucket', 'oldPots', 'roofVent', 'streetLamp', 'bicycle']);

await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const files = process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync(path.join(ROOT, 'assets')).filter(f => f.endsWith('.glb')).map(f => path.join(ROOT, 'assets', f));
let before = 0, after = 0;
for (const f of files) {
  const id = path.basename(f, '.glb'), size0 = fs.statSync(f).size;
  const doc = await io.read(f);
  if (doc.getRoot().listExtensionsUsed().some(e => e.extensionName === 'EXT_meshopt_compression')) { console.log(`  ${id}: already optimized`); continue; }
  const steps = [dedup()];
  if (id.endsWith('Hi')) steps.push(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.3, error: 0.008 }));
  if (SMALL.has(id)) steps.push(textureCompress({ encoder: sharp, resize: [512, 512], targetFormat: 'jpeg', quality: 85 }));
  steps.push(prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await doc.transform(...steps);
  await io.write(f, doc);
  const size1 = fs.statSync(f).size; before += size0; after += size1;
  console.log(`  ${id}: ${(size0 / 1024).toFixed(0)} KB → ${(size1 / 1024).toFixed(0)} KB`);
}
if (before) console.log(`✓ ${(before / 1048576).toFixed(1)} MB → ${(after / 1048576).toFixed(1)} MB`);
