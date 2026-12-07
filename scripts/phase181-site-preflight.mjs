import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const origin="https://solqvia.com";
const read=p=>fs.readFileSync(path.join(root,p),"utf8");
const exists=p=>fs.existsSync(path.join(root,p))&&fs.statSync(path.join(root,p)).isFile();
const xml=read("sitemap.xml");
const urls=[...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1].trim());
const problems=[],review=[],rows=[],titles=new Map(),descs=new Map(),paragraphs=new Map(),paramTargets=new Map();
const add=(map,key,value)=>{if(!key)return;const s=map.get(key)||new Set();s.add(value);map.set(key,s);};
const clean=s=>s.replace(/<[^>]+>/g," ").replace(/&nbsp;|&#160;/g," ").replace(/\s+/g," ").trim();
function attr(tag,name){return tag.match(new RegExp("\\b"+name+"\\s*=\\s*([\"'])(.*?)\\1","i"))?.[2]??"";}
function fileFor(u){if(u.origin!==origin)return null;const p=decodeURIComponent(u.pathname).replace(/^\/+/,"");const a=p.endsWith("/")||!p?p+"index.html":p;return exists(a)?a:exists(a+"/index.html")?a+"/index.html":null;}
const record=(arr,page,issue,detail)=>arr.push({page,issue,detail});
if(urls.length!==802||new Set(urls).size!==urls.length)record(problems,"sitemap.xml","url_set",{count:urls.length,unique:new Set(urls).size,expected:802});
for(const url of urls){
 let u,p;try{u=new URL(url);p=fileFor(u);}catch(e){record(problems,url,"invalid_url",String(e));continue;}
 if(!p){record(problems,url,"missing_file",null);continue;}
 const s=read(p),markup=s.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,"").replace(/<!--[\s\S]*?-->/g,"");
 const tags=[...markup.matchAll(/<(?:link|meta|a)\b[^>]*>/gi)].map(x=>x[0]);
 const canonical=tags.filter(t=>/^<link\b/i.test(t)&&attr(t,"rel").toLowerCase()==="canonical");
 if(canonical.length!==1||attr(canonical[0]||"","href")!==url)record(problems,p,"canonical",{count:canonical.length,values:canonical.map(t=>attr(t,"href"))});
 const robots=tags.filter(t=>/^<meta\b/i.test(t)&&attr(t,"name").toLowerCase()==="robots");
 if(robots.some(t=>/\bnoindex\b/i.test(attr(t,"content"))))record(problems,p,"sitemap_noindex",null);
 const title=clean(markup.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]||"");
 const desc=tags.find(t=>/^<meta\b/i.test(t)&&attr(t,"name").toLowerCase()==="description");
 if(!title)record(problems,p,"missing_title",null);else add(titles,title,p);
 if(desc)add(descs,clean(attr(desc,"content")),p);else record(review,p,"missing_description",null);
 const ids=[...markup.matchAll(/<[^>]+>/g)].map(m=>attr(m[0],"id")).filter(Boolean);
 const idSet=new Set(ids);if(ids.length!==idSet.size)record(problems,p,"duplicate_ids",[...new Set(ids.filter((id,i)=>ids.indexOf(id)!==i))]);
 const hrefs=tags.filter(t=>/^<a\b/i.test(t)).map(t=>attr(t,"href")).filter(Boolean);
 let internal=0;const missing=new Set(),badHash=new Set();
 for(const raw of hrefs){if(raw.startsWith("#")){try{const id=decodeURIComponent(raw.slice(1));if(id&&!idSet.has(id))badHash.add(raw);}catch{badHash.add(raw);}continue;}
  if(/^(?:mailto:|tel:|javascript:|data:)/i.test(raw))continue;
  try{const target=new URL(raw.replace(/&amp;/g,"&"),u);if(target.origin!==origin)continue;internal++;if(!fileFor(target))missing.add(raw);if(target.search)add(paramTargets,target.pathname,p);}catch{record(review,p,"unparsed_href",raw);}
 }
 if(missing.size)record(problems,p,"missing_internal_targets",[...missing]);if(badHash.size)record(problems,p,"missing_local_fragment",[...badHash]);
 let techModified=null;for(const m of s.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){try{const j=JSON.parse(m[1]),g=Array.isArray(j)?j:j["@graph"]||[j];const a=g.find(x=>x["@type"]==="TechArticle");if(a)techModified=a.dateModified||null;}catch(e){record(problems,p,"jsonld_parse",String(e));}}
 const article=markup.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1]||"";
 for(const m of article.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)){const para=clean(m[1]);if(para.length>=90)add(paragraphs,para,p);}
 rows.push({page:p,title,internal_links:internal,tech_modified:techModified});
}
const duplicates=map=>[...map].filter(([,v])=>v.size>1).map(([text,v])=>({text,pages:[...v]}));
const repeated=[...paragraphs].filter(([,v])=>v.size>=10).sort((a,b)=>b[1].size-a[1].size).map(([text,v])=>({text,pages:[...v],count:v.size}));
const report={scope:"Sitemap-listed static HTML only; not browser, Google index, external link or semantic content verification.",checked_at:new Date().toISOString(),url_count:urls.length,files_checked:rows.length,pass:problems.length===0,problems,review,duplicate_titles:duplicates(titles),duplicate_descriptions:duplicates(descs),repeated_article_paragraphs:repeated,parameter_link_targets:[...paramTargets].map(([pathname,v])=>({pathname,source_pages:v.size})),rows};
const output=process.argv[2];
if(output){fs.writeFileSync(path.resolve(output),JSON.stringify(report,null,2)+"\n");console.log(JSON.stringify({files_checked:rows.length,pass:report.pass,errors:problems.length,duplicate_titles:report.duplicate_titles.length,duplicate_descriptions:report.duplicate_descriptions.length,repeated_paragraphs:repeated.length,output},null,2));}
else console.log(JSON.stringify(report,null,2));
if(!report.pass)process.exitCode=1;
