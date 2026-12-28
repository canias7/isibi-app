// THE DOCS TYPE: a document anyone who opens it can edit in place (bold, italic, headings, lists, quotes, links), kept in the
// page's database (the db capability: collection "doc", document "main", as Markdown) so every viewer sees the same text,
// and saved as a .md file (the downloads capability). The data file gives the first text; once someone edits it, the
// database's copy wins, and Coder reads or changes it with the artifact tool's database calls.
import { shell, text } from "./base.mjs";

export const docs = {
  id: "docs",
  name: "Docs",
  description: "A document people edit in place (rich text), kept in the page's own database; saves as Markdown.",
  designSystems: false,
  capabilities: { db: {}, downloads: {} },
  instructions: [
    "The document's data file is JSON: { \"title\": \"…\", \"markdown\": \"…\" }. `markdown` is the first text of the document (at most 200,000 characters): # and ## headings, paragraphs, - lists, 1. lists, > quotes, **bold**, *italic*, `code`, [links](https://…) and tables (| Item | Price | with a | --- | --- | line under the first row).",
    "Once published, the owner and the people given edit access change it in place, and everyone else reads it; the edits are kept in the page's database (collection \"doc\", document \"main\", field `markdown`), which then wins over the data file. To change a document someone has edited, read that document from the database and write it back there rather than publishing the data file again.",
    "Write it as a document people will keep: a clear title, short sections with headings, plain words.",
  ].join("\n"),
  sample: { title: "Project plan", markdown: "# Project plan\n\nA short plan for the next month.\n\n## Goals\n\n- Ship the **phone app**\n- Make sign-in take two steps\n\n## Open questions\n\n> Who owns the launch email?\n\nWrite answers right here: this page saves as you type." },
  normalize(d) {
    if (!d || typeof d !== "object" || Array.isArray(d)) return { error: "the document's data must be a JSON object with title and markdown" };
    if (typeof d.markdown !== "string") return { error: "the document needs `markdown`: its text" };
    if (d.markdown.length > 200000) return { error: "the document's markdown is at most 200,000 characters" };
    const md = text(d.markdown, 200000);
    const h1 = /^#\s+(.+)$/m.exec(md);
    return { data: { title: text(d.title, 120) || (h1 ? h1[1].trim() : "") || "Document", markdown: md } };
  },
  render(data, { ds, title } = {}) {
    return shell({ title: title || data.title, ds, data, type: "docs", css: CSS, body: BODY, script: MD_JS + SCRIPT });
  },
};

const CSS = "#bar{position:sticky;top:0;z-index:2;display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:10px 16px;padding-top:calc(10px + env(safe-area-inset-top,0px));background:var(--bg);border-bottom:1px solid var(--border)}#bar .sp{flex:1}" +
  "#paper{max-width:760px;margin:24px auto 80px;padding:40px 48px;background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);min-height:60vh}" +
  "#doc{outline:none;font-size:17px;line-height:1.65}#doc h1{font-size:34px;line-height:1.2;margin:.2em 0 .5em}#doc h2{font-size:24px;margin:1.4em 0 .4em}#doc h3{font-size:19px;margin:1.2em 0 .3em}#doc p{margin:.6em 0}" +
  "#doc blockquote{margin:.8em 0;padding:.2em 1em;border-left:4px solid var(--accent);color:var(--muted)}#doc code{font-family:ui-monospace,Menlo,monospace;background:var(--bg);padding:.05em .3em;border-radius:5px}#doc a{color:var(--accent)}#doc table{display:block;overflow-x:auto;max-width:100%;border-collapse:collapse;margin:1em 0;font-size:16px}#doc th,#doc td{border:1px solid var(--border);padding:6px 12px;text-align:left;vertical-align:top;min-width:3em}#doc th{background:var(--bg)}" +
  "@media (max-width:640px){#paper{margin:12px 16px 60px;padding:20px 18px}}";
const BODY = '<div id="bar" role="toolbar" aria-label="Formatting">' +
  '<button class="tb-btn" data-cmd="bold" title="Bold"><b>B</b></button><button class="tb-btn" data-cmd="italic" title="Italic"><i>I</i></button>' +
  '<button class="tb-btn" data-block="H1">Title</button><button class="tb-btn" data-block="H2">Heading</button><button class="tb-btn" data-block="P">Text</button>' +
  '<button class="tb-btn" data-cmd="insertUnorderedList">List</button><button class="tb-btn" data-cmd="insertOrderedList">1. List</button><button class="tb-btn" data-block="BLOCKQUOTE">Quote</button><button class="tb-btn" id="link">Link</button>' +
  '<span class="sp"></span><span class="tb-status" id="status" role="status"></span><button class="tb-btn" id="md">Save .md</button></div>' +
  '<main id="paper"><article id="doc" contenteditable="true" spellcheck="true" aria-label="Document"></article></main>';
/** Markdown to safe DOM, and the DOM back to Markdown (in the page; also run by the tests). */
// (TABLES, 2026-12-28: one was shown as its raw | bars |, all in one paragraph, and saved that way at the first edit.)
export const MD_JS = "function tcells(l){return l.trim().replace(/^\\|/,'').replace(/\\|$/,'').replace(/\\\\\\|/g,'\\u0001').split('|').map(function(c){return c.replace(/\\u0001/g,'|').trim()})}" +
  "function isTable(a,b){return /\\|/.test(a||'')&&/\\|/.test(b||'')&&/^[\\s|:-]+$/.test(b)&&tcells(b).every(function(c){return /^:?-+:?$/.test(c)})&&tcells(a).length===tcells(b).length}" +
  "function mdToDom(md,root){root.textContent='';var L=String(md||'').replace(/\\r\\n?/g,'\\n').split('\\n'),i=0,list=null;" +
  "function flush(){list=null}while(i<L.length){var l=L[i];var m;" +
  "if(!l.trim()){flush();i++;continue}" +
  "if((m=/^(#{1,3})\\s+(.*)$/.exec(l))){flush();root.appendChild(mk('h'+m[1].length,'',m[2]));i++;continue}" +
  "if((m=/^>\\s?(.*)$/.exec(l))){flush();var q=document.createElement('blockquote');var t=[m[1]];i++;while(i<L.length&&/^>\\s?/.test(L[i])){t.push(L[i].replace(/^>\\s?/,''));i++}inl(q,t.join(' '));root.appendChild(q);continue}" +
  "if((m=/^\\s*([-*]|\\d+[.)])\\s+(.*)$/.exec(l))){var tag=/\\d/.test(m[1])?'OL':'UL';if(!list||list.tagName!==tag){list=document.createElement(tag);root.appendChild(list)}list.appendChild(mk('li','',m[2]));i++;continue}" +
  "if(isTable(l,L[i+1])){flush();var hd=tcells(l),al=tcells(L[i+1]),tb=document.createElement('table');var row=function(cs,t){var tr=document.createElement('tr');hd.forEach(function(_,k){var c=mk(t,'',cs[k]||'');if(/:$/.test(al[k]))c.style.textAlign=/^:/.test(al[k])?'center':'right';tr.appendChild(c)});tb.appendChild(tr)};" +
  "row(hd,'th');i+=2;while(i<L.length&&/\\|/.test(L[i])){row(tcells(L[i]),'td');i++}root.appendChild(tb);continue}" +
  "flush();var p=[l];i++;while(i<L.length&&L[i].trim()&&!isTable(L[i],L[i+1])&&!/^(#{1,3}\\s|>|\\s*([-*]|\\d+[.)])\\s)/.test(L[i])){p.push(L[i]);i++}root.appendChild(mk('p','',p.join(' ')))}" +
  "if(!root.firstChild)root.appendChild(document.createElement('p'))}" +
  "function inlMd(n){var o='';n.childNodes.forEach(function(c){if(c.nodeType===3){o+=c.nodeValue;return}if(c.nodeType!==1)return;var t=c.tagName,x=inlMd(c);if(t==='B'||t==='STRONG')o+=x.trim()?'**'+x+'**':x;else if(t==='I'||t==='EM')o+=x.trim()?'*'+x+'*':x;else if(t==='CODE')o+='`'+x+'`';" +
  "else if(t==='A'&&/^https?:/.test(c.getAttribute('href')||''))o+='['+x+']('+c.getAttribute('href')+')';else if(t==='BR')o+=' ';else o+=x});return o.replace(/\\u00a0/g,' ')}" +
  "function domToMd(root){var out=[];root.childNodes.forEach(function(c){if(c.nodeType===3){if(c.nodeValue.trim())out.push(c.nodeValue.trim());return}if(c.nodeType!==1)return;var t=c.tagName;" +
  "if(/^H[1-6]$/.test(t)){var lv=Math.min(3,+t[1]);out.push('#'.repeat(lv)+' '+inlMd(c).trim())}else if(t==='UL'||t==='OL'){var k=0;c.querySelectorAll(':scope > li').forEach(function(li){k++;out.push((t==='OL'?k+'. ':'- ')+inlMd(li).trim())});out.push('')}" +
  "else if(t==='TABLE'){[].forEach.call(c.rows,function(tr,k){var cs=[].slice.call(tr.cells);out.push('| '+cs.map(function(x){return inlMd(x).replace(/\\s+/g,' ').trim().replace(/\\|/g,'\\\\|')}).join(' | ')+' |');if(!k)out.push('| '+cs.map(function(x){var a=x.style.textAlign;return a==='center'?':---:':a==='right'?'---:':'---'}).join(' | ')+' |')})}" +
  "else if(t==='BLOCKQUOTE'){out.push('> '+inlMd(c).trim())}else{var s=inlMd(c).trim();if(s)out.push(s)}if(t!=='UL'&&t!=='OL')out.push('')});return out.join('\\n').replace(/\\n{3,}/g,'\\n\\n').trim()+'\\n'}";
const SCRIPT = "var doc=document.getElementById('doc'),timer=null,last='',ready=!DB;doc.contentEditable=String(ready);" +
  "function title(){var h=doc.querySelector('h1');return (h&&h.textContent.trim())||DATA.title||'document'}" +
  "function save(){var md=domToMd(doc);if(md===last||!ready)return;last=md;if(!DB){status('Edits are kept only in this window');return}status('Saving…');DB.set('doc','main',{markdown:md,updated:new Date().toISOString()}).then(function(){status('Saved')}).catch(function(e){last='';unsaved(e)})}" +
  "doc.addEventListener('input',function(){status('Editing…');clearTimeout(timer);timer=setTimeout(save,700)});" +
  "document.querySelectorAll('[data-cmd]').forEach(function(b){b.addEventListener('mousedown',function(e){e.preventDefault()});b.onclick=function(){document.execCommand(b.dataset.cmd);save()}});" +
  "document.querySelectorAll('[data-block]').forEach(function(b){b.addEventListener('mousedown',function(e){e.preventDefault()});b.onclick=function(){document.execCommand('formatBlock',false,b.dataset.block);save()}});" +
  "var lk=document.getElementById('link');lk.addEventListener('mousedown',function(e){e.preventDefault()});lk.onclick=function(){var sel=window.getSelection();if(!sel||sel.isCollapsed){status('Select some words first, then Link');return}var box=document.createElement('input');box.placeholder='https://…';box.className='tb-btn';box.style.minWidth='220px';var r=sel.getRangeAt(0);lk.after(box);box.focus();box.onkeydown=function(e){if(e.key==='Enter'){var v=box.value.trim();box.remove();if(/^https?:\\/\\//.test(v)){sel.removeAllRanges();sel.addRange(r);document.execCommand('createLink',false,v);save()}else status('A link starts with https://')}else if(e.key==='Escape')box.remove()}};" +
  "document.getElementById('md').onclick=function(){var name=title().replace(/[^\\w .-]+/g,'').trim().slice(0,60)||'document';dl(name+'.md',domToMd(doc),'text/markdown')};" +
  "function load(md){mdToDom(md,doc);last=domToMd(doc)}" +
  "load(DATA.markdown);if(DB){status('Loading…');DB.get('doc','main').then(function(d){if(d&&typeof d.markdown==='string')load(d.markdown);ready=true;doc.contentEditable='true';status('Saved')}).catch(function(){status('Could not read the saved copy. Reload the page to edit it.')})}else status('Edits are kept only in this window');" +
  "window.__doc={md:function(){return domToMd(doc)},load:load};";
