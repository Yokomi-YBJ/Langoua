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
   ARBRE GÉNÉALOGIQUE , D3.js hierarchical family tree, editable
   Reproduces the classic "D3.js family tree" layout style:
   - generations stacked top to bottom (d3.tree)
   - spouses drawn as adjacent cards joined by a short link
   - children dropping from the midpoint between the two
     parents, connected with right-angle "elbow" links
   - rectangular cards, thin borders, centered labels
   - an empty dashed placeholder card for a childless couple
   - wheel-zoom + drag-to-pan via d3-zoom

   Data model: a FLAT list of people keyed by id (not a nested
   object), because the user can add a member in any direction ,
   child, spouse, or PARENT. A parent addition has to become the
   new top of the tree, which a nested "children" structure can't
   express without re-nesting everything; a flat list with
   parentId/partnerId links can. The hierarchy actually rendered
   by d3.hierarchy is rebuilt from this flat list on every change.

   Persisted to localStorage so it survives a reload, as requested.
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

  const STORAGE_KEY = 'langoua_family_tree_v1';

  /* ----------------------------------------------------
     Default fictional family, as a flat list. Each person:
       { id, name, partnerId, parentId }
     - partnerId links two people as a couple (symmetric).
     - parentId points to ONE of the two parents in a couple
       (or a single parent); the other parent, if any, is
       found via that parent's partnerId. This is enough to
       reconstruct full parent-child grouping.
     - childless: true marks a couple that deliberately has
       no children yet, so the empty dashed placeholder card
       renders under them (matching the reference style).
  ---------------------------------------------------- */
  const DEFAULT_PEOPLE = [
    { id:'jean',     name:'Jean',     partnerId:'isabelle', parentId:null },
    { id:'isabelle', name:'Isabelle', partnerId:'jean',     parentId:null },

    { id:'kevin',  name:'Kévin', partnerId:'emma', parentId:'jean' },
    { id:'emma',   name:'Emma',  partnerId:'kevin', parentId:null },
    { id:'ann',    name:'Ann',   partnerId:'georges', parentId:'jean' },
    { id:'georges',name:'Georges', partnerId:'ann', parentId:null },

    { id:'aaron', name:'Aaron', partnerId:null, parentId:'kevin' },
    { id:'sarah', name:'Sarah', partnerId:null, parentId:'kevin' },
    { id:'james', name:'James', partnerId:'lea', parentId:'kevin' },
    { id:'lea',   name:'Léa',   partnerId:'james', parentId:null },

    { id:'marc',    name:'Marc',    partnerId:null, parentId:'ann' },
    { id:'hannah',  name:'Hannah',  partnerId:'williams', parentId:'ann', childless:true },
    { id:'williams',name:'Williams',partnerId:'hannah', parentId:null },

    { id:'rose', name:'Rose', partnerId:null, parentId:'james' },
    { id:'ange', name:'Ange', partnerId:null, parentId:'james' }
  ];

  /* ----------------------------------------------------
     Persistence
  ---------------------------------------------------- */
  function loadPeople(){
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if(!raw) return DEFAULT_PEOPLE.map(p => Object.assign({}, p));
      const parsed = JSON.parse(raw);
      if(Array.isArray(parsed) && parsed.length) return parsed;
      return DEFAULT_PEOPLE.map(p => Object.assign({}, p));
    } catch(e){
      console.warn('Langoua: lecture localStorage impossible, arbre par défaut utilisé ,', e);
      return DEFAULT_PEOPLE.map(p => Object.assign({}, p));
    }
  }

  function savePeople(){
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(people));
    } catch(e){
      console.warn('Langoua: écriture localStorage impossible , l\'ajout ne sera pas conservé après rechargement.', e);
    }
  }

  let people = loadPeople();
  let idCounter = 0;

  function makeId(name){
    idCounter++;
    const base = String(name).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'');
    return (base || 'membre') + '-' + Date.now().toString(36) + idCounter;
  }

  function findPerson(id){ return people.find(p => p.id === id) || null; }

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
  const ADD_BTN_R = 9;         // radius of the "+" button on each card

  /* ----------------------------------------------------
     Rebuild a d3.hierarchy-friendly nested tree from the flat
     `people` list. A "unit" is one person, or a person + their
     partner if they have one , each unit becomes one hierarchy
     node. The root unit is whichever person (or couple) has no
     parentId; if a parent gets added above the current root,
     that new person naturally becomes the parentless one and
     therefore the new root on the next rebuild.
  ---------------------------------------------------- */
  function buildHierarchy(){
    const byId = new Map(people.map(p => [p.id, p]));
    const childrenByParentId = new Map();
    people.forEach(p => {
      if(p.parentId){
        if(!childrenByParentId.has(p.parentId)) childrenByParentId.set(p.parentId, []);
        childrenByParentId.get(p.parentId).push(p);
      }
    });

    const renderedUnitIds = new Set(); // person ids already placed in a unit, to avoid rendering a partner twice

    function unitChildrenOf(person){
      // Children are recorded against exactly one parent id; gather them
      // from whichever of the two partners they were attached to.
      const ownKids = childrenByParentId.get(person.id) || [];
      const partnerKids = person.partnerId ? (childrenByParentId.get(person.partnerId) || []) : [];
      const merged = ownKids.concat(partnerKids.filter(k => ownKids.indexOf(k) === -1));
      return merged;
    }

    function toNode(person){
      renderedUnitIds.add(person.id);
      const partner = person.partnerId ? byId.get(person.partnerId) : null;
      if(partner) renderedUnitIds.add(partner.id);

      const kids = unitChildrenOf(person);
      return {
        id: person.id,
        partnerId: partner ? partner.id : null,
        name: person.name,
        partner: partner ? partner.name : null,
        placeholder: !!person.placeholder,
        partnerPlaceholder: !!(partner && partner.placeholder),
        root: !person.parentId && !(partner && partner.parentId),
        childless: !!(partner && kids.length === 0),
        children: kids.length ? kids.map(toNode) : undefined
      };
    }

    // Root unit: a person with no parentId, preferring one whose partner
    // also has no parentId (a "founding couple") over a lone parentless
    // partner of someone who does have a parentId.
    let rootPerson = people.find(p => {
      if(p.parentId) return false;
      const partner = p.partnerId ? byId.get(p.partnerId) : null;
      return !partner || !partner.parentId;
    });
    if(!rootPerson) rootPerson = people[0];

    return d3.hierarchy(toNode(rootPerson));
  }

  /* ----------------------------------------------------
     Full render: rebuilds layout + SVG from scratch. Called on
     first load and after every add-member action. Re-rendering
     the whole tree (rather than patching) keeps this in sync
     with the flat data model with far less code, and the tree
     stays small enough in this demo for that to be instant.
  ---------------------------------------------------- */
  let zoomBehavior = null;
  let svg = null;
  let rootSel = null;
  let currentViewW = 0, currentViewH = 0;

  function render(preserveView){
    const rootData = buildHierarchy();

    const UNIT_W = CARD_W * 2 + SPOUSE_GAP;
    const treeLayout = d3.tree()
      .nodeSize([UNIT_W + SIBLING_GAP, LEVEL_HEIGHT])
      .separation((a, b) => a.parent === b.parent ? 1 : 1.2);
    treeLayout(rootData);

    const allNodes = rootData.descendants();
    const allLinks = rootData.links();

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    allNodes.forEach(n => {
      minX = Math.min(minX, n.x - UNIT_W / 2);
      maxX = Math.max(maxX, n.x + UNIT_W / 2);
      minY = Math.min(minY, n.y);
      maxY = Math.max(maxY, n.y + CARD_H + (n.data.childless ? LEVEL_HEIGHT : 0));
    });
    const contentWidth = maxX - minX;
    const contentHeight = maxY - minY;
    const PADDING = 40;

    if(!svg){
      svg = d3.select(svgEl);
      rootSel = d3.select(rootG);
    }
    rootSel.selectAll('*').remove();

    currentViewW = contentWidth + PADDING * 2;
    currentViewH = contentHeight + PADDING * 2;
    svg.attr('viewBox', `0 0 ${currentViewW} ${currentViewH}`);

    const offsetX = PADDING - minX;
    const offsetY = PADDING - minY;

    const linkLayer = rootSel.append('g').attr('class', 'tree-link-layer');

    allNodes.forEach(n => {
      if(n.data.partner){
        const cx = n.x + offsetX;
        const cy = n.y + offsetY + CARD_H / 2;
        linkLayer.append('line')
          .attr('class', 'tree-spouse-link')
          .attr('x1', cx - SPOUSE_GAP / 2).attr('y1', cy)
          .attr('x2', cx + SPOUSE_GAP / 2).attr('y2', cy);
      }
    });

    allLinks.forEach(link => {
      const parentCx = link.source.x + offsetX;
      // The descent line starts at the same height as the short spouse-link
      // segment (vertical middle of the cards), not at the bottom edge of
      // the cards. This is what the reference screenshots do: the line
      // visibly continues from the husband/wife junction point downward,
      // so it reads as "this couple, together" rather than pointing at
      // either individual card. For a single parent (no partner), that
      // same vertical position is used for consistency.
      const parentJunctionY = link.source.y + offsetY + CARD_H / 2;
      const childCx = link.target.x + offsetX;
      const childTopY = link.target.y + offsetY;
      const midY = parentJunctionY + (childTopY - parentJunctionY) / 2;
      linkLayer.append('path')
        .attr('class', 'tree-link')
        .attr('d', `M ${parentCx} ${parentJunctionY} L ${parentCx} ${midY} L ${childCx} ${midY} L ${childCx} ${childTopY}`);
    });

    const nodeLayer = rootSel.append('g').attr('class', 'tree-node-layer');

    function appendCard(g, cx, cy, label, isRoot, personId, isPlaceholder){
      g.append('rect')
        .attr('class', 'tree-card' + (isRoot ? ' tree-card--root' : '') + (isPlaceholder ? ' tree-card--empty' : ''))
        .attr('x', cx - CARD_W / 2).attr('y', cy)
        .attr('width', CARD_W).attr('height', CARD_H)
        .attr('rx', 4);
      g.append('text')
        .attr('class', 'tree-label' + (isRoot ? ' tree-label--root' : '') + (isPlaceholder ? ' tree-label--placeholder' : ''))
        .attr('x', cx).attr('y', cy + CARD_H / 2)
        .text(label);

      // "+" add-member button, top-right corner of the card
      const btn = g.append('g')
        .attr('class', 'tree-add-btn')
        .attr('tabindex', '0')
        .attr('role', 'button')
        .attr('aria-label', 'Ajouter un membre lié à ' + label)
        .attr('transform', `translate(${cx + CARD_W / 2}, ${cy})`);
      btn.append('circle').attr('r', ADD_BTN_R);
      btn.append('text').attr('y', 0.5).text('+');
      btn.on('click', (event) => {
        event.stopPropagation();
        openMemberForm(personId, cx + CARD_W / 2, cy);
      });
      btn.on('keydown', (event) => {
        if(event.key === 'Enter' || event.key === ' '){
          event.preventDefault();
          openMemberForm(personId, cx + CARD_W / 2, cy);
        }
      });
    }

    allNodes.forEach(n => {
      const g = nodeLayer.append('g').attr('class', 'tree-unit');
      const cx = n.x + offsetX;
      const topY = n.y + offsetY;
      const isRoot = !!n.data.root;

      if(n.data.partner){
        const leftCx = cx - (CARD_W + SPOUSE_GAP) / 2;
        const rightCx = cx + (CARD_W + SPOUSE_GAP) / 2;
        appendCard(g, leftCx, topY, n.data.name, isRoot, n.data.id, n.data.placeholder);
        appendCard(g, rightCx, topY, n.data.partner, false, n.data.partnerId, n.data.partnerPlaceholder);

        if(n.data.childless){
          const placeholderY = topY + LEVEL_HEIGHT;
          linkLayer.append('path')
            .attr('class', 'tree-link')
            .attr('d', `M ${cx} ${topY + CARD_H} L ${cx} ${placeholderY + CARD_H / 2} L ${cx} ${placeholderY + CARD_H / 2}`);
          g.append('rect')
            .attr('class', 'tree-card tree-card--empty')
            .attr('x', cx - CARD_W / 2).attr('y', placeholderY)
            .attr('width', CARD_W).attr('height', CARD_H)
            .attr('rx', 4);
        }
      } else {
        appendCard(g, cx, topY, n.data.name, isRoot, n.data.id, n.data.placeholder);
      }
    });

    if(!zoomBehavior){
      zoomBehavior = d3.zoom()
        .scaleExtent([0.4, 2.5])
        .on('zoom', (event) => { rootSel.attr('transform', event.transform); });
      svg.call(zoomBehavior);
    }

    if(preserveView){
      // Keep whatever pan/zoom the user currently has instead of jumping
      // back to a fitted view every time a member is added.
    } else {
      requestAnimationFrame(fitToView);
    }
  }

  function fitToView(){
    if(!svg || !zoomBehavior) return;
    const wrapRect = wrapEl.getBoundingClientRect();
    const scale = Math.min(wrapRect.width / currentViewW, wrapRect.height / currentViewH, 1) * 0.92;
    const tx = (wrapRect.width - currentViewW * scale) / 2;
    const ty = (wrapRect.height - currentViewH * scale) / 2;
    svg.call(zoomBehavior.transform, d3.zoomIdentity.translate(tx, ty).scale(scale));
  }

  window.addEventListener('resize', fitToView, { passive: true });

  const zoomInBtn = document.getElementById('treeZoomIn');
  const zoomOutBtn = document.getElementById('treeZoomOut');
  const zoomResetBtn = document.getElementById('treeZoomReset');
  if(zoomInBtn) zoomInBtn.addEventListener('click', () => svg.transition().duration(200).call(zoomBehavior.scaleBy, 1.3));
  if(zoomOutBtn) zoomOutBtn.addEventListener('click', () => svg.transition().duration(200).call(zoomBehavior.scaleBy, 0.75));
  if(zoomResetBtn) zoomResetBtn.addEventListener('click', fitToView);

  const resetDataBtn = document.getElementById('treeResetData');
  if(resetDataBtn){
    resetDataBtn.addEventListener('click', () => {
      people = DEFAULT_PEOPLE.map(p => Object.assign({}, p));
      savePeople();
      closeMemberForm();
      render(false);
    });
  }

  /* ----------------------------------------------------
     Add-member mini form: opened by a card's "+" button.
     Supports adding a child, a spouse, or a parent of the
     clicked person , the three relation types requested.
  ---------------------------------------------------- */
  const formPanel = document.getElementById('memberForm');
  const formInner = document.getElementById('memberFormInner');
  const formNameInput = document.getElementById('memberFormName');
  const formAnchorName = document.getElementById('memberFormAnchorName');
  const formError = document.getElementById('memberFormError');
  const formClose = document.getElementById('memberFormClose');
  const formRelationRow = document.getElementById('memberFormRelationRow');

  let activeAnchorId = null;

  function openMemberForm(personId, svgX, svgY){
    const person = findPerson(personId);
    if(!person || !formPanel) return;
    activeAnchorId = personId;
    formAnchorName.textContent = person.name;
    formError.hidden = true;
    formError.textContent = '';
    formNameInput.value = '';

    // A person who already has a partner can't be given a second one ,
    // hide that option rather than silently overwriting the existing bond.
    const spouseOption = formRelationRow.querySelector('input[value="spouse"]');
    const spouseLabel = spouseOption ? spouseOption.closest('.radio-pill') : null;
    if(spouseLabel) spouseLabel.style.display = person.partnerId ? 'none' : '';
    if(person.partnerId && spouseOption && spouseOption.checked){
      formRelationRow.querySelector('input[value="child"]').checked = true;
    }

    // A person who already has a parentId can't get a second parent
    // recorded through this simple demo model. Their spouse's own parent
    // status is irrelevant here , two married people have separate
    // bloodlines, so it must never gate this option.
    const parentOption = formRelationRow.querySelector('input[value="parent"]');
    const parentLabel = parentOption ? parentOption.closest('.radio-pill') : null;
    const alreadyHasParent = !!person.parentId;
    if(parentLabel) parentLabel.style.display = alreadyHasParent ? 'none' : '';
    if(alreadyHasParent && parentOption && parentOption.checked){
      formRelationRow.querySelector('input[value="child"]').checked = true;
    }

    formPanel.hidden = false;
    formNameInput.focus();
  }

  function closeMemberForm(){
    if(!formPanel) return;
    formPanel.hidden = true;
    activeAnchorId = null;
  }

  if(formClose) formClose.addEventListener('click', closeMemberForm);
  if(wrapEl){
    wrapEl.addEventListener('click', (event) => {
      // Click on empty canvas space closes the form (but not clicks that
      // bubble from the form itself or from a card's "+" button).
      if(formPanel && !formPanel.hidden && event.target === svgEl){
        closeMemberForm();
      }
    });
  }
  document.addEventListener('keydown', (event) => {
    if(event.key === 'Escape' && formPanel && !formPanel.hidden) closeMemberForm();
  });

  if(formInner){
    formInner.addEventListener('submit', (event) => {
      event.preventDefault();
      if(!activeAnchorId) return;
      const anchor = findPerson(activeAnchorId);
      if(!anchor) return;

      const name = formNameInput.value.trim();
      if(!name){
        formError.textContent = 'Merci d\'indiquer un prénom.';
        formError.hidden = false;
        formNameInput.focus();
        return;
      }

      const relation = (formRelationRow.querySelector('input[name="member-relation"]:checked') || {}).value || 'child';
      const newId = makeId(name);

      if(relation === 'spouse'){
        if(anchor.partnerId){
          formError.textContent = anchor.name + ' a déjà un·e conjoint·e dans cet arbre.';
          formError.hidden = false;
          return;
        }
        people.push({ id:newId, name, partnerId:anchor.id, parentId:null, childless:true });
        anchor.partnerId = newId;
      } else if(relation === 'parent'){
        // Only the clicked person's OWN parentId matters here. Their
        // spouse having (or not having) a recorded parent is irrelevant ,
        // two married people have separate bloodlines by definition, so
        // Ann already having a parent must never block Georges from
        // getting his own.
        if(anchor.parentId){
          formError.textContent = 'Un parent est déjà enregistré pour ' + anchor.name + '.';
          formError.hidden = false;
          return;
        }
        people.push({ id:newId, name, partnerId:null, parentId:null });
        anchor.parentId = newId;
      } else if(relation === 'sibling'){
        // A sibling is "another child of the SAME parent(s) as the person
        // clicked" , and only that person's own lineage, never their
        // spouse's. A spouse is, by definition, not a blood relative, so
        // their parentId must never be borrowed here: doing so would make
        // the new sibling share a parent with their own in-law, which is
        // exactly the kind of incorrect (and uncomfortable) family
        // structure this needs to avoid. If the clicked person has no
        // recorded parent yet, we create a discreet placeholder parent for
        // THEM specifically (rendered as a dashed, italic "Parent inconnu"
        // card) so the new sibling has somewhere to attach , the user can
        // flesh that placeholder out later via its own "+" button.
        let parentId = anchor.parentId;
        if(!parentId){
          const placeholderId = makeId('parent-inconnu');
          people.push({ id:placeholderId, name:'Parent inconnu', partnerId:null, parentId:null, placeholder:true });
          anchor.parentId = placeholderId;
          parentId = placeholderId;
        }
        people.push({ id:newId, name, partnerId:null, parentId:parentId });
      } else {
        // child , attach to the clicked person directly (unitChildrenOf
        // also picks up children recorded against their partner).
        people.push({ id:newId, name, partnerId:null, parentId:anchor.id });
      }

      savePeople();
      closeMemberForm();
      render(true);
    });
  }

  render(false);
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

  function isPanelScrolledToBottom(){
    // Small tolerance so "close enough to the bottom" still counts as
    // "following along", accounting for sub-pixel scroll rounding.
    return panel.scrollHeight - panel.scrollTop - panel.clientHeight < 24;
  }

  function typewrite(el, text, done){
    if(reduceMotion){
      el.textContent = text;
      panel.scrollTop = panel.scrollHeight;
      if(done) done();
      return;
    }
    let i = 0;
    const speed = 14;
    (function step(){
      // Only auto-follow if the reader hasn't scrolled away to look at
      // something earlier in the conversation; otherwise the animation
      // would keep yanking their view back down on every character.
      const shouldFollow = isPanelScrolledToBottom();
      el.textContent = text.slice(0, i);
      if(shouldFollow) panel.scrollTop = panel.scrollHeight;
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
