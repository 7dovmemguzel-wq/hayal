/**
 * Toplu simülasyon: dağılımları gözlemek ve taktik etkisini eşleştirilmiş seed'lerle ölçmek için.
 * npm run batch -- [maçSayısı]
 * Hiçbir sonuç sonradan düzeltilmez; burada yalnızca ölçülür.
 */
import { runLeagueSample, summarize } from '../src/sim/batch';
const n = Number(process.argv[2] ?? 56);
const t0 = performance.now();
const results = runLeagueSample(n, 'batch');
const ms = performance.now() - t0;
console.log(summarize(results));
console.log(`\n${n} maç, ${(ms / 1000).toFixed(1)} sn (maç başına ${(ms / n).toFixed(0)} ms)`);
