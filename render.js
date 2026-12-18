/* Locally bundled Markdown + KaTeX. Model HTML is never trusted. */
(() => {
  const escape = s => s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function math(source, display) {
    try { return katex.renderToString(source.trim(), {displayMode:display,throwOnError:true,trust:false,strict:'ignore',maxExpand:500,maxSize:20,output:'htmlAndMathml'}); }
    catch { return '<code class="math-fallback" title="Не удалось разобрать формулу">'+escape(source)+'</code>'; }
  }
  marked.use({extensions:[
    {name:'mathBlock',level:'block',start:s=>s.search(/\$\$|\\\[|^\[\s*$/m),tokenizer(s){
      const m=/^\$\$([\s\S]+?)\$\$(?:\n|$)/.exec(s)||/^\\\[([\s\S]+?)\\\](?:\n|$)/.exec(s)||/^\[\s*\n([\s\S]*?\\[a-zA-Z]+[\s\S]*?)\n\]\s*(?:\n|$)/.exec(s)||/^(\\(?:frac|rho|partial|nabla|sum|int|sqrt|begin)\b[^\n]*)(?:\n|$)/.exec(s);
      if(m)return {type:'mathBlock',raw:m[0],text:m[1]};},renderer:t=>'<div class="math-block">'+math(t.text,true)+'</div>'},
    {name:'mathInline',level:'inline',start:s=>s.search(/\$|\\\(|\(\\/),tokenizer(s){const m=/^\\\(([\s\S]+?)\\\)/.exec(s)||/^\$(?!\$)([^$\n]+?)\$(?!\$)/.exec(s)||/^\((\\[^\n]+?)\)/.exec(s);if(m)return {type:'mathInline',raw:m[0],text:m[1]};},renderer:t=>math(t.text,false)}
  ]});
  window.renderContent = (node,text) => {
    // Sanitize Markdown before inserting KaTeX's trusted generated DOM.
    // Math output includes MathML; DOMPurify supports it by default.
    node.innerHTML=DOMPurify.sanitize(marked.parse(text,{gfm:true,breaks:true}),{FORBID_TAGS:['img','style','iframe','form','input'],FORBID_ATTR:['id','name']});
    node.querySelectorAll('a').forEach(a=>{a.target='_blank';a.rel='noopener noreferrer';});
  };
})();
