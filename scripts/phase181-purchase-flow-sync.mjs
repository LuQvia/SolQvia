import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const dir=path.join(root,"assets","data");
const p=path.join(dir,"phase119-used-smartphone-purchase-flow-v1.json");
const original=JSON.parse(fs.readFileSync(p,"utf8"));
const j=JSON.parse(JSON.stringify(original));
const src=JSON.parse(fs.readFileSync(path.join(dir,"phase116-used-smartphone-model-check-v1.json"),"utf8"));
const ids=new Set(["smartphone-c59365d5ba38","smartphone-703a3a66b983","smartphone-a135ae6593c3","smartphone-f4af5911098c","smartphone-e5209dbbacb3"]);
const m=new Map(src.records.filter(r=>ids.has(r.id)).map(r=>[r.id,r]));
if(m.size!==5)throw Error("Expected five verified source records");
let n=0;
for(const r of j.records){const v=m.get(r.id);if(!v)continue;if(!v.phase181_identity_review||!v.model_number)throw Error("Verified source data missing "+r.id);n++;r.model_number=v.model_number;r.evidence=v.evidence;r.phase181_identity_review=v.phase181_identity_review;r.model_check={...r.model_check,verification_priority:v.verification_priority,sim:v.sim,felica:v.felica,network:v.network};r.gaps_ja=v.gaps_ja;r.gaps_en=v.gaps_en;}
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
if(n!==5||!j.records.every((r,i)=>ids.has(r.id)||eq(r,original.records[i])))throw Error("Unexpected row change");
j.counts.high_verification_priority=j.records.filter(r=>r.model_check.verification_priority.code==="high").length;
const changed=!eq(original,j);
if(process.argv.includes("--write")&&changed){const tmp=p+".tmp";fs.writeFileSync(tmp,JSON.stringify(j,null,2)+"\n");fs.renameSync(tmp,p);}
console.log(JSON.stringify({target_records:n,total_records:j.records.length,high_priority:j.counts.high_verification_priority,change_needed:changed,written:changed&&process.argv.includes("--write")},null,2));
