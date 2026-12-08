import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {execFileSync} from "node:child_process";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const data=JSON.parse(fs.readFileSync(path.join(root,"scripts/data/phase181-9-english-reconciliation.json"),"utf8"));
function improve(slug,html,data){
 const e=s=>String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
 const marker=/See the Japanese source record for the exact wording|Technical markers:/i;
 const original=html, oldMarkers=(html.match(/See the Japanese source record for the exact wording/gi)||[]).length;
 if(!marker.test(html))return {html,changes:0,markers:0};
 const section=(id,fn)=>{
  const re=new RegExp('(<section\\b[^>]*\\bid="'+id+'"[^>]*>)([\\s\\S]*?)(<\\/section>)','gi');
  const m=[...html.matchAll(re)];if(m.length!==1)throw Error(slug+" section "+id+" count "+m.length);
  const x=m[0];html=html.replace(x[0],()=>x[1]+fn(x[2])+x[3]);
 };
 const table=rows=>'<div class="table-wrap"><table><tbody>'+rows.map(([k,v])=>'<tr><th scope="row">'+e(k)+'</th><td>'+e(v)+'</td></tr>').join("")+"</tbody></table></div>";
 const matrix=(headers,rows)=>'<div class="table-wrap"><table><thead><tr>'+headers.map(v=>'<th scope="col">'+e(v)+'</th>').join("")+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map((v,i)=>i===0?'<th scope="row">'+e(v)+'</th>':'<td>'+e(v)+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>';
 const ordered=steps=>'<ol class="phone-steps">'+steps.map(x=>'<li>'+e(x)+'</li>').join("")+'</ol>';
 const p=x=>'<p>'+e(x)+'</p>';
 const checked="Editorial English reconciliation of the existing Japanese guide; no new provider or real-device test. Check the linked official conditions before acting.";
 if(data.mnp[slug]){
  const d=data.mnp[slug];
  section("summary",()=>'<h2>'+e(d.name)+' — MNP port-out at a glance</h2>'+table([["Provider",d.name],["MNP One-Stop",d.one],["Reservation-number timing",d.timing],["Validity",d.validity],["Primary method",d.method],["Evidence","Existing Japanese source review (2026-08-08)"+(d.date?"; timing source reviewed "+d.date:"")]])+p(checked));
  section("before",()=>'<h2>When the request is blocked</h2>'+p(d.block)+p("Confirm the line and receiving-carrier requirements. Do not submit an ordinary cancellation to obtain a reservation number."));
  section("order",()=>'<h2>Recommended troubleshooting order</h2>'+ordered(d.steps));
  section("boundary",()=>'<h2>Before moving the number</h2>'+p("The reservation number and receiving-provider activation are different stages. Keep the old line active until the port completes; verify final charges and any SIM return instructions separately."));
  if(d.source&&!html.includes(d.source)){section("sources",s=>{if(!s.includes("</ul>"))throw Error("missing source list");return s.replace("</ul>",'<li><a href="'+e(d.source)+'" rel="nofollow noopener">mineo reservation-number issuance support (existing Japanese source)</a></li></ul>')});}
 }else if(data.device[slug]){
  const d=data.device[slug];
  section("summary",s=>{
   for(const [label,v] of Object.entries(d.fields||{})){
    const needle='<tr><th>'+label+'</th><td>';const re=new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+'[\\s\\S]*?<\\/td><\\/tr>','g');
    const m=s.match(re);if(!m||m.length!==1)throw Error(slug+" field "+label);
    s=s.replace(re,()=>needle+e(v)+'</td></tr>');
   }
   return s;
  });
  section("carrier-fit",s=>'<h2>Compatibility across Japan&apos;s four major carriers</h2>'+matrix(["Target network","SolQvia rating","Basis","Important boundary"],["NTT Docomo","au","SoftBank","Rakuten Mobile"].map((n,i)=>[n,...d.fits[i]]))+p("Ratings describe the reviewed domestic record, not a service guarantee. Test data, calls, SMS and IMS separately; missing bands cannot be added by APN changes."));
  section("variant",()=>'<h2>Japan vs overseas model boundary</h2>'+p(d.variant)+p("For imported variants, verify the exact regional model, Japan regulatory conformity and target-carrier service conditions. "+checked));
  if(slug==="iphone-se-3rd-2022-japan-region-esim-band-carrier-compatibility"){
   const old="iPhone Se 3rd 2022 Japan Region eSIM Band A2595 on Japan's 4 Carriers: Bands, eSIM, VoLTE and APN";
   const next="iPhone SE (3rd generation) A2782 in Japan: Bands, eSIM, VoLTE and APN";
   const n=html.split(old).length-1;if(n!==6)throw Error("Unexpected old SE title count "+n);
   html=html.replaceAll(old,next);
  }
 }else if(data.special[slug]){
  const d=data.special[slug];
  if(d.kind==="kids"){
   section("record",()=>'<h2>Six kids-phone sales records</h2>'+matrix(d.headers,d.matrix)+p("In the recorded Docomo table, SK-41D, KY-41C and SH-03M also have neither calls nor data marked supported on Rakuten. Conditional call results are not universal guarantees."));
  }else{
   section("device",()=>'<h2>'+e(d.kind==="router-comparison"?"Five portable-router records":"Device-specific technical record")+'</h2>'+(d.rows?table(d.rows):matrix(d.headers,d.matrix)));
  }
  section("overview",()=>'<h2>What to verify first</h2>'+p(d.lead)+p(checked));
  section("checks",()=>'<h2>Recommended diagnostic order</h2>'+ordered(d.steps));
  section("safety",()=>'<h2>Important boundary</h2>'+p(d.kind==="kids"?"Do not rely on location, notifications or emergency contacts until the intended service has been confirmed. The recorded official support and radio comparison are not new SolQvia physical tests.":d.kind==="tablet"?"The recorded data-only tablet does not support voice VoLTE. Verify data connectivity and eSIM profile availability independently; avoid deleting a working profile before recovery access is confirmed.":"A data-router band match is not service authorization. Preserve working APN/profile settings, verify the subscription and avoid assuming voice functionality or third-party network guarantees."));
 }else throw Error("Unapproved slug "+slug);
 if(marker.test(html))throw Error("Unresolved placeholder "+slug);
 if(html===original)throw Error("No change "+slug);
 return {html,changes:1,markers:oldMarkers};
}
const baseline=JSON.parse(fs.readFileSync(path.join(root,"scripts/reports/phase181-8-4-full-site-audit.json"),"utf8"));
const expected=baseline.review.filter(x=>x.kind==="english_placeholder").map(x=>x.page).sort();
const slugs=[...Object.keys(data.mnp),...Object.keys(data.device),...Object.keys(data.special)];
const pages=slugs.map(x=>"en/technology/smartphone/"+x+"/index.html").sort();
if(expected.length!==28||JSON.stringify(expected)!==JSON.stringify(pages))throw Error("Unapproved target scope");
const edits=pages.map(p=>{const before=fs.readFileSync(path.join(root,p),"utf8"),slug=p.split("/").at(-2),ja=p.replace(/^en\//,"ja/");if(!fs.existsSync(path.join(root,ja)))throw Error("Missing Japanese source "+ja);const a=improve(slug,before,data);if(improve(slug,a.html,data).html!==a.html)throw Error("Non-idempotent "+p);const get=(h,re)=>[...h.matchAll(re)].map(m=>m[0]);for(const re of [/<link\b[^>]*(?:rel="canonical"|hreflang=)[^>]*>/gi,/<meta\b[^>]*name="robots"[^>]*>/gi,/<meta\b[^>]*(?:property="og:url"|name="description"|property="og:description")[^>]*>/gi])if(JSON.stringify(get(before,re))!==JSON.stringify(get(a.html,re)))throw Error("Unrelated metadata changed "+p);if(!a.html.includes("Open Japanese page"))throw Error("Japanese link lost "+p);return {page:p,japanese_source:ja,content:a.html,changed:a.html!==before,markers_removed:a.markers};});
const write=process.argv.includes("--write");if(write){if(edits.filter(x=>x.changed).length!==28)throw Error("Unexpected changed count");for(const e of edits){const f=path.join(root,e.page),tmp=f+".phase181-tmp";fs.writeFileSync(tmp,e.content,"utf8");fs.renameSync(tmp,f)}}
const repeated=baseline.repeated_paragraphs.map(g=>{const t=g.text;let category,action;if(/^(Copy, cut and paste|Learn tap, long-press|Take screenshots)/.test(t)){category="related-navigation";action="Retain useful related-link descriptions; measure separately from article prose.";}else if(/response is used only/.test(t)){category="privacy";action="Keep the common privacy disclosure.";}else if(/このページの比較単位/.test(t)){category="variant-record-template";action="Review whether the adjacent variant table already communicates these facts; replace generic introductory paragraphs with exact differentiators where evidence exists.";}else if(/This page is the English companion|Record the change|Not necessarily\. The menu|No\. A reset|OS builds|Do not assume the cause|Complete one step|Menu names and locations|Stop as soon|Record how to reproduce|Do not begin with|Work from the top|Labels and locations|Go back and confirm|Test another connection|Escalate with device/.test(t)){category="generic-diagnostic-prose";action="Review actual question, symptom and procedure for every affected page; replace with specific troubleshooting and retain safety cautions.";}else if(/このサービス名はXmobile/.test(t)){category="shared-provider-procedure";action="Retain evidence-based shared Xmobile process; differentiate actual brand eligibility, conditions and source references rather than paraphrasing identical facts.";}else{category="shared-technical-or-safety";action="Review context; retain necessary common technical definitions, compatibility limitations, and reversible troubleshooting safeguards. Rewrite only where page-specific evidence improves usefulness.";}return {count:g.count,text:t,category,action,pages:g.pages};});
const categories={};for(const x of repeated)categories[x.category]=(categories[x.category]||0)+1;
const report={schema_version:"1.0",source_commit:execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim(),write,checked_pages:pages.length,changed_pages:edits.filter(e=>e.changed).length,markers_removed:edits.reduce((n,x)=>n+x.markers_removed,0),article_types:{mnp:Object.keys(data.mnp).length,device:Object.keys(data.device).length,special:Object.keys(data.special).length},changes:edits.map(({content,...e})=>e),repeated_paragraph_baseline:{groups:repeated.length,categories,inventory:repeated},scope:"28 English articles reconciled with existing Japanese companions at the baseline commit. Existing source check dates and canonical/index policies preserved. Not a new external source or real-device audit; classification of repetition is not a completed 802-page semantic review."};
const out=process.argv.find(a=>a.startsWith("--report="))?.slice(9);if(out){fs.mkdirSync(path.dirname(path.resolve(out)),{recursive:true});fs.writeFileSync(path.resolve(out),JSON.stringify(report,null,2)+"\n");}console.log(JSON.stringify({checked_pages:report.checked_pages,changed_pages:report.changed_pages,markers_removed:report.markers_removed,article_types:report.article_types,repeated_categories:categories},null,2));
