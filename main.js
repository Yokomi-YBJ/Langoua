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
   ARBRE GÉNÉALOGIQUE , D3.js hierarchical family tree
   Reproduces the classic "D3.js family tree" layout style:
   - generations stacked top to bottom (d3.tree)
   - spouses drawn as adjacent cards joined by a short link
   - children dropping from the midpoint between the two
     parents, connected with right-angle "elbow" links
   - rectangular cards, thin borders, centered labels
   - an empty dashed placeholder card for a childless couple
   - wheel-zoom + drag-to-pan via d3-zoom
   Data is fictional and lives only in this file (FAMILY_DATA).
====================================================== */
(function(){
  if(typeof d3 === 'undefined'){
    console.warn('Langoua: D3.js n\'a pas pu être chargé , la démonstration de l\'arbre est indisponible.');
    return;
  }

  const svgEl = document.getElementById('treeCanvas');
  const wrapEl = document.getElementById('treeCanvasWrap');
  const rootG = document.getElementById('treeRoot');
  if(!svgEl || !wrapEl || !rootG) return;

  /* ----------------------------------------------------
     Fictional family data. Each "unit" is a couple (or a
     single person) with its own children array. A couple
     with an empty children array still renders one dashed
     placeholder card, matching the reference screenshots.
  ---------------------------------------------------- */
  const FAMILY_DATA = {
    partner: 'Isabelle',
    name: 'Jean',
    root: true,
    children: [
      {
        name: 'Kévin',
        partner: 'Emma',
        children: [
          { name: 'Aaron' },
          { name: 'Sarah' },
          {
            name: 'James',
            partner: 'Léa',
            children: [
              { name: 'Rose' },
              { name: 'Ange' }
            ]
          }
        ]
      },
      {
        name: 'Ann',
        partner: 'Georges',
        children: [
          { name: 'Marc' },
          {
            name: 'Hannah',
            partner: 'Williams',
            children: [] // childless couple -> empty placeholder card
          }
        ]
      }
    ]
  };

  /* ----------------------------------------------------
     Layout constants, tuned to match the reference: compact
     rectangular cards, generous vertical gap per generation,
     spouses touching with a short connector between them.
  ---------------------------------------------------- */
  const CARD_W = 88;
  const CARD_H = 34;
  const SPOUSE_GAP = 6;        // gap between the two spouse cards
  const LEVEL_HEIGHT = 96;     // vertical distance between generations
  const SIBLING_GAP = 26;      // horizontal gap d3.tree uses between units

  /* ----------------------------------------------------
     Convert FAMILY_DATA into a d3.hierarchy-friendly tree
     where each "unit" (single person or couple) is one node.
  ---------------------------------------------------- */
  function toHierarchyNode(unit){
    return {
      name: unit.name,
      partner: unit.partner || null,
      root: !!unit.root,
      childless: !!(unit.partner && unit.children && unit.children.length === 0),
      children: (unit.children && unit.children.length) ? unit.children.map(toHierarchyNode) : undefined
    };
  }

  const rootData = d3.hierarchy(toHierarchyNode(FAMILY_DATA));

  // Each unit's rendered width depends on whether it's a couple (two cards
  // + gap) or a single person (one card) , d3.tree's default separation
  // assumes equal-width nodes, so we widen the layout's node size to the
  // widest unit and center narrower ones within that slot.
  const UNIT_W = CARD_W * 2 + SPOUSE_GAP;

  const treeLayout = d3.tree()
    .nodeSize([UNIT_W + SIBLING_GAP, LEVEL_HEIGHT])
    .separation((a, b) => a.parent === b.parent ? 1 : 1.2);

  treeLayout(rootData);

  const allNodes = rootData.descendants();
  const allLinks = rootData.links();

  // d3.tree lays out nodes with (x = across, y = down); the reference
  // screenshots are top-to-bottom, so x/y map directly to horizontal/
  // vertical screen position without any swap.
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  allNodes.forEach(n => {
    minX = Math.min(minX, n.x - UNIT_W / 2);
    maxX = Math.max(maxX, n.x + UNIT_W / 2);
    minY = Math.min(minY, n.y);
    maxY = Math.max(maxY, n.y + CARD_H);
  });
  const contentWidth = maxX - minX;
  const contentHeight = maxY - minY;
  const PADDING = 40;

  /* ----------------------------------------------------
     SVG setup
  ---------------------------------------------------- */
  const svg = d3.select(svgEl);
  const root = d3.select(rootG);
  root.selectAll('*').remove();

  const viewW = contentWidth + PADDING * 2;
  const viewH = contentHeight + PADDING * 2;
  svg.attr('viewBox', `0 0 ${viewW} ${viewH}`);

  const offsetX = PADDING - minX;
  const offsetY = PADDING - minY;

  /* ----------------------------------------------------
     Links , drawn first so cards sit on top.
     1) Spouse link: short straight segment between the two
        cards of a couple.
     2) Parent→child elbow link: vertical, then horizontal,
        then vertical again, starting at the midpoint under
        the parent couple (or single parent) and landing on
        top of the child unit's midpoint , the classic
        right-angle "elbow" connector from the reference.
  ---------------------------------------------------- */
  const linkLayer = root.append('g').attr('class', 'tree-link-layer');

  allNodes.forEach(n => {
    if(n.data.partner){
      const cx = n.x + offsetX;
      const cy = n.y + offsetY + CARD_H / 2;
      const leftEdge = cx - SPOUSE_GAP / 2;
      const rightEdge = cx + SPOUSE_GAP / 2;
      linkLayer.append('line')
        .attr('class', 'tree-spouse-link')
        .attr('x1', leftEdge).attr('y1', cy)
        .attr('x2', rightEdge).attr('y2', cy);
    }
  });

  allLinks.forEach(link => {
    const parentCx = link.source.x + offsetX;
    const parentBottomY = link.source.y + offsetY + CARD_H;
    const childCx = link.target.x + offsetX;
    const childTopY = link.target.y + offsetY;
    const midY = parentBottomY + (childTopY - parentBottomY) / 2;

    const d = `M ${parentCx} ${parentBottomY}
               L ${parentCx} ${midY}
               L ${childCx} ${midY}
               L ${childCx} ${childTopY}`;
    linkLayer.append('path')
      .attr('class', 'tree-link')
      .attr('d', d);
  });

  /* ----------------------------------------------------
     Cards , one <g> per unit, containing either one card
     (single person) or two adjacent cards (couple), each
     with a centered name label. A childless couple also
     gets a dashed empty placeholder card below it, exactly
     as seen in the reference screenshot.
  ---------------------------------------------------- */
  const nodeLayer = root.append('g').attr('class', 'tree-node-layer');

  function appendCard(g, cx, cy, label, isRoot){
    g.append('rect')
      .attr('class', 'tree-card' + (isRoot ? ' tree-card--root' : ''))
      .attr('x', cx - CARD_W / 2)
      .attr('y', cy)
      .attr('width', CARD_W)
      .attr('height', CARD_H)
      .attr('rx', 4);
    g.append('text')
      .attr('class', 'tree-label' + (isRoot ? ' tree-label--root' : ''))
      .attr('x', cx)
      .attr('y', cy + CARD_H / 2)
      .text(label);
  }

  allNodes.forEach(n => {
    const g = nodeLayer.append('g').attr('class', 'tree-unit');
    const cx = n.x + offsetX;
    const topY = n.y + offsetY;
    const isRoot = !!n.data.root;

    if(n.data.partner){
      const leftCx = cx - (CARD_W + SPOUSE_GAP) / 2;
      const rightCx = cx + (CARD_W + SPOUSE_GAP) / 2;
      appendCard(g, leftCx, topY, n.data.name, isRoot);
      appendCard(g, rightCx, topY, n.data.partner, false);

      if(n.data.childless){
        // Empty dashed placeholder card one generation below, matching
        // the reference screenshot's blank rectangle for a childless pair.
        const placeholderY = topY + LEVEL_HEIGHT;
        linkLayer.append('path')
          .attr('class', 'tree-link')
          .attr('d', `M ${cx} ${topY + CARD_H}
                      L ${cx} ${placeholderY + CARD_H / 2}
                      L ${cx} ${placeholderY + CARD_H / 2}`);
        g.append('rect')
          .attr('class', 'tree-card tree-card--empty')
          .attr('x', cx - CARD_W / 2)
          .attr('y', placeholderY)
          .attr('width', CARD_W)
          .attr('height', CARD_H)
          .attr('rx', 4);
      }
    } else {
      appendCard(g, cx, topY, n.data.name, isRoot);
    }
  });

  /* ----------------------------------------------------
     Zoom & pan , d3-zoom, matching the reference's mouse-
     wheel-to-zoom / drag-to-pan behaviour. Buttons provide
     the same actions for touch/keyboard users.
  ---------------------------------------------------- */
  const zoomBehavior = d3.zoom()
    .scaleExtent([0.4, 2.5])
    .on('zoom', (event) => {
      root.attr('transform', event.transform);
    });

  svg.call(zoomBehavior);

  // Initial view: fit the whole tree in the visible area, centered.
  function fitToView(){
    const wrapRect = wrapEl.getBoundingClientRect();
    const scale = Math.min(
      wrapRect.width / viewW,
      wrapRect.height / viewH,
      1
    ) * 0.92;
    const tx = (wrapRect.width - viewW * scale) / 2;
    const ty = (wrapRect.height - viewH * scale) / 2;
    svg.call(
      zoomBehavior.transform,
      d3.zoomIdentity.translate(tx, ty).scale(scale)
    );
  }

  // svg has no viewBox-driven CSS sizing race here since width/height come
  // from the wrap element's CSS (100%); run after layout has settled.
  requestAnimationFrame(fitToView);
  window.addEventListener('resize', fitToView, { passive: true });

  const zoomInBtn = document.getElementById('treeZoomIn');
  const zoomOutBtn = document.getElementById('treeZoomOut');
  const zoomResetBtn = document.getElementById('treeZoomReset');
  if(zoomInBtn) zoomInBtn.addEventListener('click', () => svg.transition().duration(200).call(zoomBehavior.scaleBy, 1.3));
  if(zoomOutBtn) zoomOutBtn.addEventListener('click', () => svg.transition().duration(200).call(zoomBehavior.scaleBy, 0.75));
  if(zoomResetBtn) zoomResetBtn.addEventListener('click', fitToView);
})();

/* ======================================================
   DIALOGUE , simulated historical-memory Q&A
   Canned, clearly-labelled demo answers (see .dialogue__note
   in the markup). No network calls to a real AI , this loads
   a local JSON knowledge base (data/histoire_cameroun_peuples.json)
   and matches the question's keywords against it.
====================================================== */
(function(){
  const panel = document.getElementById('dialoguePanel');
  const form = document.getElementById('dialogueForm');
  const input = document.getElementById('dialogueInput');
  const suggestions = document.getElementById('dialogueSuggestions');
  if(!panel || !form || !input) return;

  // Small talk that isn't historical content stays local , the JSON file is
  // reserved for actual Cameroon history / peoples knowledge.
  const SMALL_TALK = [
    {
      match: /qui es[ -]tu|c'est quoi langoua|présente[- ]toi|à quoi tu sers|comment tu marches|comment ça marche/i,
      text: "Je suis l'aperçu de la mémoire vivante de Langoua : dans la version complète, je croiserai les archives de musées partenaires et les arbres généalogiques rendus publics pour répondre à vos questions sur l'histoire du Cameroun."
    },
    {
      match: /^(bonjour|salut|bonsoir|hello|coucou|cc)\b/i,
      text: "Bonjour ! Posez-moi une question sur l'histoire du Cameroun ou sur la généalogie , je réponds ici à un aperçu limité de sujets pour cette démonstration."
    },
    {
      match: /merci|super|top|génial/i,
      text: "Avec plaisir. N'hésitez pas à essayer une autre question , sur un royaume, une figure historique, ou la façon de reconstituer une lignée ancienne."
    }
  ];

  const DEFAULT_FALLBACK = "Je n'ai pas d'info là-dessus pour le moment , je suis encore en cours de construction. N'hésitez pas à reformuler ou à explorer un autre sujet.";

  const STOPWORDS = new Set(['de','des','du','le','la','les','un','une','et','en','au','aux','à','a','sur','pour','avec','dans','ce','qui','que','ces','ses','son','sa','ont','est','sont','par']);
  // Words too generic to usefully distinguish entries , they appear across
  // many topics (e.g. "cameroun" is in nearly every answer) and would
  // otherwise win ties on questions they have nothing specific to do with.
  const GENERIC_WORDS = new Set(['cameroun','peuple','peuples','histoire','région','villages','village']);
  // Group names (mambila, mbum, bamiléké, gbaya...) appear in the keywords
  // of nearly every entry belonging to that group, so on their own they're
  // a weak signal , scored lower so a specific keyword (e.g. "sua", "peul")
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
        // appear verbatim , "d'où viennent les Bamiléké" then matches the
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
      // etc.) the dialogue still works , every question just gets the
      // fallback rather than the page breaking.
      console.warn('Langoua: impossible de charger la base de connaissances JSON ,', err);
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

    // Require at least one real keyword match , a zero score means the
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
        status.textContent = "Un souci est survenu , réessayez dans un instant.";
        status.classList.add('is-error');
      }
    } catch(err){
      status.textContent = "Connexion impossible , vérifiez votre réseau et réessayez.";
      status.classList.add('is-error');
    }
  });
})();
