import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {execFileSync} from "node:child_process";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),"utf8"));
const baseline=read("scripts/reports/phase181-9-1-english-reconciliation.json");
const data=read("scripts/data/phase181-9-2-diagnostics.json");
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
function repairVariant(s,p,expected){
 const clean=x=>String(x??"").replace(/<[^>]+>/g," ").replace(/&amp;/g,"&").replace(/&nbsp;/g," ").replace(/\s+/g," ").trim();
 const esc=x=>String(x).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
 const re=/<section\b[^>]*id="phase111-exact-variant-delta"[^>]*>[\s\S]*?<\/section>/gi;
 const matches=[...s.matchAll(re)];if(matches.length!==1)throw Error(p+" variant section count");
 const old=matches[0][0];
 const paragraphs=[...old.matchAll(/<p\b[^>]*>[\s\S]*?<\/p>/gi)];
 const template=paragraphs.filter(m=>clean(m[0])===expected);
 if(!template.length){
  if(old.includes('data-phase181-variant="reconciled"'))return {content:s,report:{page:p,changed:false}};
  throw Error("Template drift "+p);
 }
 if(template.length!==1)throw Error("Ambiguous template "+p);
 const n=Number(expected.match(/国内販売レコードは(\d+)件あり/)?.[1]);
 if(n<1||n>4||!Number.isInteger(n))throw Error("Bad count "+p);
 const rows=[...old.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)].map(m=>[...m[0].matchAll(/<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map(a=>clean(a[2])));
 const get=k=>{const found=rows.filter(x=>x[0]===k&&x.length===2);if(found.length!==1)throw Error("Missing row "+p+" "+k);return found[0][1];};
 const rec=get("この販売レコード"),parts=rec.split(" / ");if(parts.length!==3||!parts[0]||!parts[2]||!["NTTドコモ","au","SoftBank","楽天モバイル"].includes(parts[1]))throw Error("Bad identity "+p+" "+rec);
 const [name,seller,model]=parts;
 if(!expected.includes(seller+"販売の記録"))throw Error("Seller mismatch "+p);
 const rating=get("4キャリア技術評価").split(" / ").map(x=>x.match(/^(NTTドコモ|au|SoftBank|楽天モバイル):([◎○△])$/));
 if(rating.length!==4||rating.some(x=>!x)||new Set(rating.map(x=>x[1])).size!==4)throw Error("Rating scope "+p);
 const low=rating.filter(x=>x[2]==="△").map(x=>x[1]),good=rating.filter(x=>x[2]==="○"||x[2]==="◎").map(x=>x[1]);
 const display=name+"（"+seller+"販売"+(model==="型番未登録"?"・型番未登録":"・"+model)+"）";
 const modelNote=model==="型番未登録"?"この販売レコードでは型番が未登録のため、端末本体の型番と販売元の個別仕様を照合してから契約・購入を判断してください。":"中古品や他社回線への移行では、本体の型番が"+model+"と一致することを先に確認してください。";
 const advice=low.length?("既存のSolQvia技術評価で△となっている"+low.join("・")+"では、対応Band・通話条件・利用先の動作確認を優先してください。"+(good.length?good.join("・")+"の評価もサービス全体の保証ではありません。":"")):"既存のSolQvia技術評価では4回線とも◎または○ですが、音声・SMS・SIM/eSIM・契約条件まで確認済みという意味ではありません。";
 const intro='<p data-phase181-variant="reconciled"><strong>'+esc(display)+"</strong>。"+esc(modelNote+" "+advice+" 国内の同名販売レコードは"+n+"件です。"+(n===1?"他の販売版との比較材料はないため、当該版の仕様と未確認項目を判断材料にします。":"下の差分は既存の一次資料の掲載整理であり、別販売版とのハードウェア差を確定するものではありません。"))+"</p>";
 let next=old.replace(template[0][0],()=>intro).replace("Phase111 / Exact variant differentiation","型番・販売版の確認");
 const delta=next.match(/<h3>一次資料のBand表で見える差<\/h3>\s*<ul>[\s\S]*?<\/ul>/);
 if(!delta)throw Error("Missing delta section "+p);
 const bands=[...delta[0].matchAll(/<li>[\s\S]*?<strong>([\s\S]*?)<\/strong>[\s\S]*?<\/li>/g)].map(x=>clean(x[1]));
 if(bands.length!==4)throw Error("Unexpected delta fields "+p);
 const flags=[];
 const getTokens=(v,k)=>new Set(v.match(k==="lte"?/\bB\d+\b/g:/\bn\d+\b/g)||[]);
 for(const [i,j,k] of [[0,1,"lte"],[2,3,"nr"]]){const a=getTokens(bands[i],k),b=getTokens(bands[j],k),overlap=[...a].filter(x=>b.has(x));if(overlap.length)flags.push({kind:"opposing_delta_overlap",radio:k,bands:overlap});}
 if(bands.slice(0,2).some(x=>/(^|\/\s*)\d+(\s*\/|$)/.test(x)))flags.push({kind:"ambiguous_unprefixed_lte_token"});
 if(n===1){
  const remaining=s.replace(old,"");const rows=[...remaining.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)].map(m=>[...m[0].matchAll(/<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map(a=>clean(a[2])));
  const bands=rows.filter(r=>r.length===2&&/^(?:国内)?(?:LTE(?:主要Band| Band)?|5G(?: NR| Band)?)$/.test(r[0]));
  if(!bands.length)throw Error("Cannot preserve actual band record "+p);
  const same=bands.map(r=>'<li><strong>'+esc(r[0])+'：</strong>'+esc(r[1])+'</li>').join("");
  next=next.replace(delta[0],()=>"<h3>当該販売版の通信仕様</h3><p>他販売版との差分は算出対象外です。以下はこの記事の既存仕様表からの抜粋です。</p><ul>"+same+"</ul>");
 }else if(flags.length){
  next=next.replace(delta[0],()=>'<h3>一次資料の掲載差（再照合対象）</h3><p>既存の差分整理に重複または表記の曖昧さがあるため、この欄だけでは対応Bandを確定しないでください。記事の型番別仕様表と公式資料を優先します。</p>'+delta[0].replace("<h3>一次資料のBand表で見える差</h3>",""));
 }else{
  next=next.replace("<h3>一次資料のBand表で見える差</h3>","<h3>一次資料に掲載されたBandの差</h3>");
 }
 if(n===1)next=next.replace("を他の国内販売レコードと分けて見る</h2>","の販売版・型番を確認する</h2>");
 return{content:s.replace(old,()=>next),report:{page:p,changed:true,sales_record_count:n,record:rec,ratings:get("4キャリア技術評価"),single_record_comparison_removed:n===1,delta_review_flags:flags,prior_delta:bands}};
}
const groups=baseline.repeated_paragraph_baseline.inventory.filter(x=>x.category==="variant-record-template");
const devices=new Map();for(const g of groups)for(const p of g.pages){if(devices.has(p))throw Error("Duplicate target "+p);devices.set(p,g.text);}
if(groups.length!==13||devices.size!==205||Object.keys(data).length!==12)throw Error("Unexpected target scope");
const planned=[];const failures=[];
const verify=(before,after,p)=>{
 const extract=(s,re)=>[...s.matchAll(re)].map(m=>m[0]).sort();
 for(const re of [/<link\b[^>]*>/gi,/<meta\b[^>]*>/gi,/<title\b[^>]*>[\s\S]*?<\/title>/gi,/<a\b[^>]*href\s*=\s*["'][^"']+["'][^>]*>/gi,/<(?:[a-z][a-z0-9:-]*)\b[^>]*\bid\s*=\s*["'][^"']+["'][^>]*>/gi]){
   // Compare IDs rather than entire opening tags only when checking the ID pattern.
   let a=extract(before,re),b=extract(after,re);
   if(JSON.stringify(a)!==JSON.stringify(b))throw Error("Unexpected metadata, link, or ID mutation "+p);
 }
};
for(const [p,expected] of devices){try{if(!p.startsWith("ja/technology/smartphone/"))throw Error("Unexpected page");const s=fs.readFileSync(path.join(root,p),"utf8"),a=repairVariant(s,p,expected);verify(s,a.content,p);if(repairVariant(a.content,p,expected).content!==a.content)throw Error("Non-idempotent");planned.push({p,content:a.content,report:{...a.report,kind:"device"}});}catch(e){failures.push({page:p,error:String(e)});}}
for(const [slug,langs] of Object.entries(data))for(const lang of ["ja","en"]){const p=lang+"/technology/smartphone/"+slug+"/index.html";try{const s=fs.readFileSync(path.join(root,p),"utf8"),a=repairDiagnostic(s,langs[lang],lang,p);verify(s,a,p);if(repairDiagnostic(a,langs[lang],lang,p)!==a)throw Error("Non-idempotent");planned.push({p,content:a,report:{page:p,changed:a!==s,kind:"diagnostic",language:lang,faq_count:3,symptom_rows:4,steps:5}});}catch(e){failures.push({page:p,error:String(e)});}}
const changed=planned.filter(x=>x.report.changed),write=process.argv.includes("--write");
if(write){if(changed.length===0)throw Error("No approved edits");for(const e of changed){const f=path.join(root,e.p),tmp=f+".phase181-tmp";fs.writeFileSync(tmp,e.content,"utf8");fs.renameSync(tmp,f)}}
const report={schema_version:"1.0",source_commit:execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim(),write,planned_pages:229,checked_pages:planned.length+failures.length,changed_pages:changed.length,device_changed:changed.filter(x=>x.report.kind==="device").length,diagnostic_changed:changed.filter(x=>x.report.kind==="diagnostic").length,single_record_comparisons_removed:changed.filter(x=>x.report.single_record_comparison_removed).length,delta_review_candidates:planned.filter(x=>x.report.delta_review_flags?.length).map(x=>({page:x.p,flags:x.report.delta_review_flags})),failures,changes:changed.map(x=>x.report),scope:"Existing variant tables and ratings, not new technical or official-source verification. For one-record cases, do not present absence of a peer record as a band difference. Twelve bilingual symptom guides use safe editorial decision trees; FAQ JSON-LD matches visible questions. Existing IDs, links, dates, metadata and index policies preserved. Skipped pages require manual review."};
const out=process.argv.find(a=>a.startsWith("--report="))?.slice(9);if(out){fs.mkdirSync(path.dirname(path.resolve(out)),{recursive:true});fs.writeFileSync(path.resolve(out),JSON.stringify(report,null,2)+"\n");}
console.log(JSON.stringify({...report,changes:undefined,delta_review_candidates:report.delta_review_candidates.length},null,2));
