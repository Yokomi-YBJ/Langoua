'use strict';

document.getElementById('year').textContent = new Date().getFullYear();

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ======================================================
   TOAST helper
====================================================== */
function toast(msg){
  const t = document.getElementById('toast');
  if(!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(()=>t.classList.remove('show'), 2600);
}

/* ======================================================
   SCROLL REVEAL
====================================================== */
(function(){
  const targets = document.querySelectorAll('.section-head, .mission__col, .arbre__stage, .dialogue__stage, .notify__inner');
  targets.forEach(el=>el.setAttribute('data-reveal',''));

  if('IntersectionObserver' in window){
    const io = new IntersectionObserver((entries)=>{
      entries.forEach(e=>{
        if(e.isIntersecting){ e.target.classList.add('is-in'); io.unobserve(e.target); }
      });
    }, {threshold:0.14, rootMargin:'0px 0px -40px 0px'});
    targets.forEach(el=>io.observe(el));
  } else {
    targets.forEach(el=>el.classList.add('is-in'));
  }

  // underline reveal for .rv spans in mission text
  const rvEls = document.querySelectorAll('.rv');
  if('IntersectionObserver' in window && rvEls.length){
    const ioRv = new IntersectionObserver((entries)=>{
      entries.forEach(e=>{ if(e.isIntersecting) e.target.classList.add('is-in'); });
    }, {threshold:0.6});
    rvEls.forEach(el=>ioRv.observe(el));
  } else {
    rvEls.forEach(el=>el.classList.add('is-in'));
  }
})();

/* ======================================================
   NAV notify button -> scroll to #notify
====================================================== */
(function(){
  const btn = document.getElementById('notifyBtnNav');
  if(!btn) return;
  btn.addEventListener('click', ()=>{
    document.getElementById('notify').scrollIntoView({behavior: reduceMotion ? 'auto' : 'smooth'});
  });
})();

/* ======================================================
   ARBRE GÉNÉALOGIQUE — interactive SVG demo
   A hand-drawn branching tree: each new ancestor grows a
   branch from the nearest existing node, not a generic
   card grid. Purely client-side, nothing persisted.
====================================================== */
(function(){
  const form = document.getElementById('treeForm');
  const nameInput = document.getElementById('ancestorName');
  const relationSelect = document.getElementById('ancestorRelation');
  const resetBtn = document.getElementById('resetTree');
  const hint = document.getElementById('treeHint');
  const branchesG = document.getElementById('treeBranches');
  const nodesG = document.getElementById('treeNodes');
  if(!form || !branchesG || !nodesG) return;

  const CENTER = {x:320, y:230};
  const NODE_R = 26;

  // direction angles (radians) tried in order to place a new node without overlap,
  // biased by relation type so grandparents go up, children go down, etc.
  const ANGLE_BIAS = {
    grandparent: [-100, -80, -120, -60],
    parent:      [-70, -50, -90, -30],
    sibling:     [0, 20, -20, 40],
    child:       [80, 100, 60, 120]
  };

  let nodes = [{ id:'root', x:CENTER.x, y:CENTER.y, label:'Vous', root:true }];
  let idCounter = 0;

  function degToRad(d){ return d * Math.PI / 180; }

  function findParentNode(){
    // attach to the root for the demo — keeps the tree legible at small scale
    return nodes[0];
  }

  function placeNode(relation){
    const parent = findParentNode();
    const angles = ANGLE_BIAS[relation] || ANGLE_BIAS.parent;
    const dist = relation === 'sibling' ? 150 : 150 + Math.min(nodes.length * 6, 40);

    for(const deg of angles){
      const rad = degToRad(deg);
      const x = parent.x + Math.cos(rad) * dist;
      const y = parent.y + Math.sin(rad) * dist;
      const clamped = {
        x: Math.max(NODE_R + 6, Math.min(640 - NODE_R - 6, x)),
        y: Math.max(NODE_R + 6, Math.min(460 - NODE_R - 6, y))
      };
      const overlaps = nodes.some(n => Math.hypot(n.x - clamped.x, n.y - clamped.y) < NODE_R * 2.1);
      if(!overlaps) return { x: clamped.x, y: clamped.y, parent };
    }
    // fallback: jittered position near parent if every preferred angle collides
    const fallbackAngle = Math.random() * Math.PI * 2;
    return {
      x: Math.max(NODE_R+6, Math.min(640-NODE_R-6, parent.x + Math.cos(fallbackAngle) * 130)),
      y: Math.max(NODE_R+6, Math.min(460-NODE_R-6, parent.y + Math.sin(fallbackAngle) * 130)),
      parent
    };
  }

  function addAncestor(name, relation){
    const { x, y, parent } = placeNode(relation);
    const id = 'n' + (++idCounter);
    const node = { id, x, y, label: name, root:false };
    nodes.push(node);

    // branch (curved path from parent to new node)
    const midX = (parent.x + x) / 2 + (Math.random()*20 - 10);
    const midY = (parent.y + y) / 2 + (Math.random()*20 - 10);
    const path = document.createElementNS('http://www.w3.org/2000/svg','path');
    path.setAttribute('d', `M ${parent.x} ${parent.y} Q ${midX} ${midY} ${x} ${y}`);
    path.setAttribute('class', 'tree-branch');
    path.style.animationDelay = '0s';
    branchesG.appendChild(path);

    // node group
    const g = document.createElementNS('http://www.w3.org/2000/svg','g');
    g.setAttribute('class', 'tree-node tree-node--added');
    g.setAttribute('tabindex', '0');
    g.setAttribute('role', 'img');
    g.setAttribute('aria-label', name + ', ' + relationLabel(relation));
    g.style.animationDelay = '.15s';

    const circle = document.createElementNS('http://www.w3.org/2000/svg','circle');
    circle.setAttribute('cx', x); circle.setAttribute('cy', y); circle.setAttribute('r', NODE_R);
    circle.setAttribute('fill', 'var(--cream)');
    circle.setAttribute('stroke', 'var(--ocher)');
    g.appendChild(circle);

    const text = document.createElementNS('http://www.w3.org/2000/svg','text');
    text.setAttribute('x', x); text.setAttribute('y', y + 4);
    text.textContent = initials(name);
    g.appendChild(text);

    const label = document.createElementNS('http://www.w3.org/2000/svg','text');
    label.setAttribute('x', x); label.setAttribute('y', y + NODE_R + 16);
    label.setAttribute('font-size', '10');
    label.setAttribute('fill', 'var(--wood-soft)');
    label.setAttribute('text-anchor', 'middle');
    label.textContent = name.length > 12 ? name.slice(0,11) + '…' : name;
    g.appendChild(label);

    nodesG.appendChild(g);
    return node;
  }

  function initials(name){
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if(!parts.length) return '?';
    return parts.slice(0,2).map(p=>p[0].toUpperCase()).join('');
  }

  function relationLabel(rel){
    return { parent:'parent', grandparent:'grand-parent', sibling:'frère ou sœur', child:'enfant' }[rel] || rel;
  }

  function renderRoot(){
    branchesG.innerHTML = '';
    nodesG.innerHTML = '';
    const g = document.createElementNS('http://www.w3.org/2000/svg','g');
    g.setAttribute('class', 'tree-node tree-node--root');
    const circle = document.createElementNS('http://www.w3.org/2000/svg','circle');
    circle.setAttribute('cx', CENTER.x); circle.setAttribute('cy', CENTER.y); circle.setAttribute('r', NODE_R + 4);
    g.appendChild(circle);
    const text = document.createElementNS('http://www.w3.org/2000/svg','text');
    text.setAttribute('x', CENTER.x); text.setAttribute('y', CENTER.y + 4);
    text.textContent = 'Vous';
    g.appendChild(text);
    nodesG.appendChild(g);
  }

  renderRoot();

  form.addEventListener('submit', (e)=>{
    e.preventDefault();
    const name = nameInput.value.trim();
    if(!name){ nameInput.focus(); return; }
    if(nodes.length >= 9){
      hint.textContent = 'Bel arbre ! Dans la vraie application, il continue de grandir sans limite.';
      return;
    }
    const relation = relationSelect.value;
    addAncestor(name, relation);
    hint.textContent = `${name} a rejoint votre arbre comme ${relationLabel(relation)}.`;
    nameInput.value = '';
    nameInput.focus();
  });

  resetBtn.addEventListener('click', ()=>{
    nodes = [{ id:'root', x:CENTER.x, y:CENTER.y, label:'Vous', root:true }];
    idCounter = 0;
    renderRoot();
    hint.textContent = "L'arbre commence toujours par vous — au centre.";
  });
})();

/* ======================================================
   DIALOGUE — simulated historical-memory Q&A
   Canned, clearly-labelled demo answers (see .dialogue__note
   in the markup). No network calls to a real AI — this loads
   a local JSON knowledge base (data/histoire_cameroun_peuples.json)
   and matches the question's keywords against it.
====================================================== */
(function(){
  const panel = document.getElementById('dialoguePanel');
  const form = document.getElementById('dialogueForm');
  const input = document.getElementById('dialogueInput');
  const suggestions = document.getElementById('dialogueSuggestions');
  if(!panel || !form || !input) return;

  // Small talk that isn't historical content stays local — the JSON file is
  // reserved for actual Cameroon history / peoples knowledge.
  const SMALL_TALK = [
    {
      match: /qui es[ -]tu|c'est quoi langoua|présente[- ]toi|à quoi tu sers|comment tu marches|comment ça marche/i,
      text: "Je suis l'aperçu de la mémoire vivante de Langoua : dans la version complète, je croiserai les archives de musées partenaires et les arbres généalogiques rendus publics pour répondre à vos questions sur l'histoire du Cameroun."
    },
    {
      match: /^(bonjour|salut|bonsoir|hello|coucou|cc)\b/i,
      text: "Bonjour ! Posez-moi une question sur l'histoire du Cameroun ou sur la généalogie — je réponds ici à un aperçu limité de sujets pour cette démonstration."
    },
    {
      match: /merci|super|top|génial/i,
      text: "Avec plaisir. N'hésitez pas à essayer une autre question — sur un royaume, une figure historique, ou la façon de reconstituer une lignée ancienne."
    }
  ];

  const DEFAULT_FALLBACK = "Je n'ai pas d'info là-dessus pour le moment — je suis encore en cours de construction. N'hésitez pas à reformuler ou à explorer un autre sujet.";

  const STOPWORDS = new Set(['de','des','du','le','la','les','un','une','et','en','au','aux','à','a','sur','pour','avec','dans','ce','qui','que','ces','ses','son','sa','ont','est','sont','par']);
  // Words too generic to usefully distinguish entries — they appear across
  // many topics (e.g. "cameroun" is in nearly every answer) and would
  // otherwise win ties on questions they have nothing specific to do with.
  const GENERIC_WORDS = new Set(['cameroun','peuple','peuples','histoire','région','villages','village']);
  // Group names (mambila, mbum, bamiléké, gbaya...) appear in the keywords
  // of nearly every entry belonging to that group, so on their own they're
  // a weak signal — scored lower so a specific keyword (e.g. "sua", "peul")
  // always wins the entry that actually covers the question, while a group
  // name alone is still enough to avoid a false "no info" fallback for a
  // plain question like "où vivent les Mambila".
  const GROUP_WORDS = new Set(['mambila','mbum','bamileke','bamiléké','gbaya','mbaya']);

  function significantWords(phrase){
    return String(phrase)
      .toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '') // strip accents
      .split(/[^a-z0-9]+/)
      // Words under 4 letters are excluded: at that length, random
      // collisions between an unrelated question word and a keyword
      // fragment (e.g. a short name embedded inside a longer proper noun)
      // become too likely to trust as a real topical signal. "sua" is kept
      // as an explicit exception since it's a real, specific Mambila term.
      .filter(w => (w.length > 3 || w === 'sua') && !STOPWORDS.has(w) && !GENERIC_WORDS.has(w));
  }

  // Knowledge base state. Loaded once, asynchronously; `ask()` waits for it
  // via `kbReady` so a question typed before the fetch resolves still gets
  // a correct answer rather than a premature fallback.
  let kbEntries = [];
  let kbFallback = DEFAULT_FALLBACK;
  let kbReady = fetch('data/histoire_cameroun_peuples.json')
    .then(res => {
      if(!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    })
    .then(data => {
      if(data && Array.isArray(data.entries)){
        // Each entry's keywords (which can be multi-word phrases like
        // "chef somié") are exploded into individual significant words.
        // Matching is then scored per-entry by how many distinct keyword
        // words appear in the question, rather than requiring a phrase to
        // appear verbatim — "d'où viennent les Bamiléké" then matches the
        // same entry as "origine bamiléké" without needing every possible
        // phrasing spelled out in the JSON.
        kbEntries = data.entries.map(entry => {
          const wordSet = new Set();
          (entry.keywords || []).forEach(k => significantWords(k).forEach(w => wordSet.add(w)));
          return { id: entry.id, titre: entry.titre, answer: entry.answer, words: Array.from(wordSet) };
        }).filter(e => e.words.length);
      }
      if(data && data.meta && typeof data.meta.fallback_response === 'string'){
        kbFallback = data.meta.fallback_response;
      }
    })
    .catch(err => {
      // If the knowledge base can't be loaded (offline preview, wrong path,
      // etc.) the dialogue still works — every question just gets the
      // fallback rather than the page breaking.
      console.warn('Langoua: impossible de charger la base de connaissances JSON —', err);
      kbEntries = [];
    });

  function normalizeQuestion(q){
    return String(q)
      .toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  // Crude French stemming: drop a trailing plural "s" then truncate to a
  // shared root, so "indépendance"/"indépendant" and "peul"/"peuls" count
  // as the same signal without every grammatical form needing to be listed
  // in the JSON.
  function stem(word){
    let w = word;
    if(w.length > 3 && w.charAt(w.length - 1) === 's') w = w.slice(0, -1);
    return w.length > 6 ? w.slice(0, 6) : w;
  }

  function findAnswer(q){
    const smallTalkHit = SMALL_TALK.find(a => a.match.test(q));
    if(smallTalkHit) return smallTalkHit.text;

    const normalized = normalizeQuestion(q);
    const questionWords = normalized.split(/[^a-z0-9]+/).filter(w => w.length > 3 || w === 'sua');
    const questionStems = questionWords.map(stem);

    let best = null;
    let bestScore = 0;
    kbEntries.forEach(entry => {
      let score = 0;
      entry.words.forEach(w => {
        if(questionStems.indexOf(stem(w)) !== -1){
          score += GROUP_WORDS.has(w) ? 0.3 : 1;
        }
      });
      if(score > bestScore){
        bestScore = score;
        best = entry;
      }
    });

    // Require at least one real keyword match — a zero score means the
    // question is genuinely outside the knowledge base.
    if(best && bestScore > 0) return best.answer;
    return kbFallback;
  }

  function appendMessage(text, who){
    const msg = document.createElement('div');
    msg.className = 'dialogue__msg dialogue__msg--' + who;
    const avatar = document.createElement('span');
    avatar.className = 'dialogue__avatar';
    avatar.textContent = who === 'user' ? 'V' : '✦';
    const p = document.createElement('p');
    p.textContent = text;
    msg.appendChild(avatar);
    msg.appendChild(p);
    panel.appendChild(msg);
    panel.scrollTop = panel.scrollHeight;
    return { msg, p };
  }

  function appendTyping(){
    const msg = document.createElement('div');
    msg.className = 'dialogue__msg dialogue__msg--system dialogue__msg--typing';
    const avatar = document.createElement('span');
    avatar.className = 'dialogue__avatar';
    avatar.textContent = '✦';
    const p = document.createElement('p');
    p.textContent = '';
    msg.appendChild(avatar);
    msg.appendChild(p);
    panel.appendChild(msg);
    panel.scrollTop = panel.scrollHeight;
    return { msg, p };
  }

  function typewrite(el, text, done){
    if(reduceMotion){ el.textContent = text; if(done) done(); return; }
    let i = 0;
    const speed = 14;
    (function step(){
      el.textContent = text.slice(0, i);
      i++;
      if(i <= text.length){ setTimeout(step, speed); }
      else if(done){ done(); }
    })();
  }

  let busy = false;
  function ask(question){
    if(busy || !question.trim()) return;
    busy = true;
    appendMessage(question.trim(), 'user');
    const typingRef = appendTyping();

    // Wait for the knowledge base fetch to resolve (it's usually already
    // done by the time someone types, but this avoids a race on first load)
    // before picking an answer, so no question is ever answered against an
    // empty, not-yet-loaded knowledge base.
    Promise.all([
      kbReady,
      new Promise(resolve => setTimeout(resolve, 650))
    ]).then(()=>{
      const answer = findAnswer(question);
      typingRef.msg.classList.remove('dialogue__msg--typing');
      typewrite(typingRef.p, answer, ()=>{ busy = false; });
    });
  }

  form.addEventListener('submit', (e)=>{
    e.preventDefault();
    const q = input.value;
    if(!q.trim()) return;
    ask(q);
    input.value = '';
  });

  if(suggestions){
    suggestions.querySelectorAll('.chip').forEach(chip=>{
      chip.addEventListener('click', ()=>{
        ask(chip.dataset.q || chip.textContent);
      });
    });
  }
})();

/* ======================================================
   NOTIFY FORM
====================================================== */
(function(){
  const form = document.getElementById('notifyForm');
  const emailInput = document.getElementById('notifyEmail');
  const status = document.getElementById('notifyStatus');
  if(!form || !emailInput || !status) return;

  form.addEventListener('submit', async (e)=>{
    e.preventDefault();
    const email = emailInput.value.trim();
    if(!email){ return; }

    status.textContent = 'Envoi en cours…';
    status.className = 'notify__status';

    try{
      const res = await fetch(form.action, {
        method:'POST',
        headers:{ 'Accept':'application/json' },
        body: new FormData(form)
      });
      if(res.ok){
        status.textContent = 'Merci ! Vous serez prévenu·e dès l\'ouverture.';
        status.classList.add('is-success');
        toast('Inscription confirmée');
        form.reset();
      } else {
        status.textContent = "Un souci est survenu — réessayez dans un instant.";
        status.classList.add('is-error');
      }
    } catch(err){
      status.textContent = "Connexion impossible — vérifiez votre réseau et réessayez.";
      status.classList.add('is-error');
    }
  });
})();
