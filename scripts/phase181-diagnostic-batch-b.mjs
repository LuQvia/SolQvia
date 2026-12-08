import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {execFileSync} from "node:child_process";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),"utf8"));
const data=read("scripts/data/phase181-9-2b-diagnostics.json");
function repairDiagnostic(s,d,lang,p){
 const esc=x=>String(x).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
 const section=(id,fn)=>{const re=new RegExp('(<section\\b[^>]*\\bid="'+id+'"[^>]*>)([\\s\\S]*?)(<\\/section>)','gi');const m=[...s.matchAll(re)];if(m.length!==1)throw Error(p+" section "+id+" count "+m.length);const a=m[0];if(/<a\b|<[^>]+\bid=|<script\b|<img\b|<svg\b|<form\b/i.test(a[2]))throw Error(p+" important nested content "+id);s=s.replace(a[0],()=>a[1]+fn(a[2])+a[3]);};
 const labels=lang==="ja"?["最初に確認すること","症状別の切り分け","症状","確認すること","影響の小さい順に確認する手順","解決しない場合・設定で直らない境界","よくある質問"]:["What to check first","Diagnose by observed symptom","Symptom","What to check","Troubleshoot in low-impact order","If the problem persists","Frequently asked questions"];
 const heading=i=>"<h2>"+esc(labels[i])+"</h2>";
 const paragraph=t=>"<p>"+esc(t)+"</p>";
 section("before",()=>heading(0)+paragraph(d.intro));
 section("scope",()=>heading(1)+'<div class="table-wrap"><table><thead><tr><th scope="col">'+labels[2]+'</th><th scope="col">'+labels[3]+'</th></tr></thead><tbody>'+d.rows.map(r=>'<tr><th scope="row">'+esc(r[0])+'</th><td>'+esc(r[1])+'</td></tr>').join("")+"</tbody></table></div>");
 section("steps",()=>heading(4)+'<ol class="phone-steps">'+d.steps.map((t,i)=>"<li><span>"+(i+1)+"</span><div>"+esc(t)+"</div></li>").join("")+"</ol>");
 section("advanced",()=>heading(5)+paragraph(d.advanced));
 section("faq",()=>heading(6)+'<div class="faq-list">'+d.faq.map(([q,a])=>'<details class="faq-item"><summary>'+esc(q)+'</summary>'+paragraph(a)+'</details>').join("")+'</div>');
 let n=0;
 s=s.replace(/(<script\b[^>]*type="application\/ld\+json"[^>]*>)([\s\S]*?)(<\/script>)/gi,(all,a,b,c)=>{const j=JSON.parse(b),nodes=j["@graph"]||[j];let changed=false;for(const o of nodes){if(o["@type"]==="FAQPage"){if(!Array.isArray(o.mainEntity)||o.mainEntity.length!==3)throw Error("Unexpected FAQ schema "+p);o.mainEntity=d.faq.map(([q,a])=>({"@type":"Question",name:q,acceptedAnswer:{"@type":"Answer",text:a}}));n++;changed=true;}}return changed?a+JSON.stringify(j).replace(/</g,"\\u003c")+c:all;});
 if(n!==1)throw Error("FAQ graph count "+p);
 return s;
}
const a=read("scripts/reports/phase181-9-1-english-reconciliation.json"),b=read("scripts/reports/phase181-9-2-full-site-audit.json");
const old=new Set(a.repeated_paragraph_baseline.inventory.filter(x=>x.category==="generic-diagnostic-prose").map(x=>x.text));
const eligible=new Set(b.repeated_paragraphs.filter(x=>old.has(x.text)).flatMap(x=>x.pages));
if(eligible.size!==107||Object.keys(data).length!==16)throw Error("Unexpected baseline");
const listed=new Set(b.rows.map(x=>x.page));
const plans=[];
const extract=(s,re)=>[...s.matchAll(re)].map(m=>m[0]).sort();
for(const [slug,langs] of Object.entries(data)){
 if(!eligible.has("en/technology/smartphone/"+slug+"/index.html"))throw Error("Unapproved slug "+slug);
 for(const lang of ["ja","en"]){
  const p=lang+"/technology/smartphone/"+slug+"/index.html",d=langs[lang];
  if(!d.intro||d.rows.length!==4||d.steps.length!==5||d.faq.length!==3||!d.advanced)throw Error("Incomplete data "+p);
  const s=fs.readFileSync(path.join(root,p),"utf8"),next=repairDiagnostic(s,d,lang,p);
  for(const re of [/<link\b[^>]*>/gi,/<meta\b[^>]*>/gi,/<title\b[^>]*>[\s\S]*?<\/title>/gi,/<a\b[^>]*href\s*=\s*["'][^"']+["'][^>]*>/gi,/<(?:[a-z][a-z0-9:-]*)\b[^>]*\bid\s*=\s*["'][^"']+["'][^>]*>/gi]){
   if(JSON.stringify(extract(s,re))!==JSON.stringify(extract(next,re)))throw Error("Metadata, link or ID changed "+p);
  }
  if(repairDiagnostic(next,d,lang,p)!==next)throw Error("Non-idempotent "+p);
  const q=next.match(/<section\b[^>]*id="faq"[^>]*>[\s\S]*?<\/section>/i)?.[0];
  if(!q||[...q.matchAll(/<details\b/g)].length!==3)throw Error("FAQ markup count "+p);
  plans.push({page:p,listed:listed.has(p),content:next,changed:s!==next,rows:4,steps:5,faqs:3});
 }
}
const changed=plans.filter(x=>x.changed),write=process.argv.includes("--write");
if(write){if(changed.length!==32)throw Error("Unexpected changed scope "+changed.length);for(const e of changed){const f=path.join(root,e.page),tmp=f+".phase181-tmp";fs.writeFileSync(tmp,e.content,"utf8");fs.renameSync(tmp,f);}}
const report={schema_version:"1.0",source_commit:execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim(),write,checked:plans.length,changed:changed.length,topics:Object.keys(data).length,listed_changed:changed.filter(x=>x.listed).length,idempotent:true,changes:plans.map(({content,...e})=>e),scope:"Sixteen symptom guides in both Japanese and English. Existing article context and stable technical reasoning; no fresh provider-source checks or physical tests. Replaced generic diagnosis, symptom table, ordered steps, escalation and visible FAQ plus matching FAQ JSON-LD. Preserve links, metadata, all existing IDs and unaffected sections."};
const output=process.argv.find(x=>x.startsWith("--report="))?.slice(9);
if(output){fs.mkdirSync(path.dirname(path.resolve(output)),{recursive:true});fs.writeFileSync(path.resolve(output),JSON.stringify(report,null,2)+"\n");}
console.log(JSON.stringify({...report,changes:undefined},null,2));
