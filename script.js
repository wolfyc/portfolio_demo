/* ============================================================
   DIAPORAMA PLEIN ÉCRAN — MOTEUR DE NAVIGATION
   ============================================================
   Principe : les 10 panneaux (.panel) sont placés sur une grille 2D
   virtuelle via leurs attributs data-col / data-row (lus une seule
   fois au chargement, convertis en left/top en vw/vh). Le conteneur
   .deck se translate ensuite en CSS pour amener le panneau courant à
   l'écran — le déplacement est vertical ou horizontal selon que le
   panneau suivant change de row ou de col.

   Un seul type de geste (molette, trackpad, flèches, boutons ↑/↓,
   swipe tactile) = UNE étape dans la séquence, quelle que soit sa
   direction visuelle. On avance/recule toujours dans le même ordre
   linéaire (0 → 9), peu importe que l'étape soit un pas "bas", "g"
   ou "d" : c'est ça qui permet à l'utilisateur de garder le même
   geste (scroll vers le bas) du début à la fin.

   Pourquoi cette approche plutôt qu'un scroll continu au pixel près :
   un scroll molette/trackpad réel avance par pas irréguliers qui ne
   tombent presque jamais exactement sur un pixel précis — un système
   à base de translation continue + alignement fin s'est révélé peu
   fiable. Ici, chaque geste ne fait qu'incrémenter/décrémenter un
   index entier et lance UNE transition CSS complète : plus aucune
   dépendance à la taille exacte du pas de scroll.
   ============================================================ */

(function () {
  'use strict';

  const MOBILE_BREAKPOINT = 768;
  // Doit correspondre à --slide-duration dans style.css. Sert à
  // verrouiller les nouvelles entrées tant que la transition tourne.
  const SLIDE_MS = 700;
  // Petite marge après la fin de la transition avant de ré-accepter un
  // geste : absorbe l'inertie d'un trackpad qui continue d'envoyer des
  // évènements "wheel" juste après le relâchement des doigts.
  const COOLDOWN_MS = 120;

  function isMobile() {
    return window.innerWidth <= MOBILE_BREAKPOINT;
  }

  function init() {
    const deck = document.getElementById('deck');
    const panels = Array.from(document.querySelectorAll('.panel'));
    if (!deck || panels.length === 0) return;

    // Étape 1 : positionner chaque panneau sur la grille (une fois pour toutes).
    panels.forEach((panel) => {
      const col = parseInt(panel.dataset.col, 10) || 0;
      const row = parseInt(panel.dataset.row, 10) || 0;
      panel.style.left = col * 100 + 'vw';
      panel.style.top = row * 100 + 'vh';

      // Image de fond plein écran pour les panneaux photo.
      if (panel.dataset.bg) {
        panel.style.backgroundImage = 'url("' + panel.dataset.bg + '")';
      }
    });

    const lastIndex = panels.length - 1;
    let index = 0;
    let locked = false;

    const progressCurrent = document.getElementById('progressCurrent');
    const progressTotal = document.getElementById('progressTotal');
    const btnPrev = document.getElementById('btnPrev');
    const btnNext = document.getElementById('btnNext');
    const dotsContainer = document.getElementById('dots');

    if (progressTotal) progressTotal.textContent = String(panels.length).padStart(2, '0');

    // Points de navigation directe (un par panneau).
    const dotEls = panels.map((_, i) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'dots__dot';
      dot.setAttribute('aria-label', 'Aller à l\'étape ' + (i + 1));
      dot.addEventListener('click', () => goTo(i));
      dotsContainer && dotsContainer.appendChild(dot);
      return dot;
    });

    function updateUI() {
      if (progressCurrent) progressCurrent.textContent = String(index + 1).padStart(2, '0');
      dotEls.forEach((dot, i) => dot.classList.toggle('is-active', i === index));
      if (btnPrev) btnPrev.disabled = index === 0;
      if (btnNext) btnNext.disabled = index === lastIndex;
    }

    function applyPosition() {
      const panel = panels[index];
      const col = parseInt(panel.dataset.col, 10) || 0;
      const row = parseInt(panel.dataset.row, 10) || 0;
      deck.style.transform = `translate(${-col * 100}vw, ${-row * 100}vh)`;
    }

    function goTo(newIndex) {
      if (isMobile()) return; // sur mobile, le diaporama est désactivé (scroll natif, voir CSS)
      newIndex = Math.max(0, Math.min(lastIndex, newIndex));
      if (newIndex === index || locked) return;
      locked = true;
      index = newIndex;
      applyPosition();
      updateUI();
      window.setTimeout(() => {
        locked = false;
      }, SLIDE_MS + COOLDOWN_MS);
    }

    // ---- Molette / trackpad -------------------------------------------------
    window.addEventListener(
      'wheel',
      (e) => {
        if (isMobile()) return;

        // Dernier panneau (contact) : son contenu peut dépasser un écran, on
        // laisse le défilement natif interne faire son travail plutôt que de
        // le bloquer — revenir en arrière se fait via le bouton ↑ ou les points.
        if (index === lastIndex) return;

        e.preventDefault();
        if (locked) return;

        const delta = e.deltaY !== 0 ? e.deltaY : e.deltaX;
        if (delta > 0) goTo(index + 1);
        else if (delta < 0) goTo(index - 1);
      },
      { passive: false }
    );

    // ---- Clavier --------------------------------------------------------------
    window.addEventListener('keydown', (e) => {
      if (isMobile()) return;
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return; // laisser taper dans le formulaire

      if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        e.preventDefault();
        goTo(index + 1);
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        goTo(index - 1);
      }
    });

    // ---- Boutons ↑ / ↓ ----------------------------------------------------
    btnPrev && btnPrev.addEventListener('click', () => goTo(index - 1));
    btnNext && btnNext.addEventListener('click', () => goTo(index + 1));

    // ---- Liens directs (footer) --------------------------------------------
    document.querySelectorAll('[data-goto]').forEach((link) => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        goTo(parseInt(link.dataset.goto, 10) || 0);
      });
    });

    // ---- Swipe tactile (trackpad tactile / écran tactile en desktop) ------
    let touchStartY = null;
    window.addEventListener(
      'touchstart',
      (e) => {
        if (isMobile()) return;
        touchStartY = e.touches[0].clientY;
      },
      { passive: true }
    );
    window.addEventListener(
      'touchend',
      (e) => {
        if (isMobile() || touchStartY === null) return;
        const dy = touchStartY - e.changedTouches[0].clientY;
        touchStartY = null;
        const SWIPE_THRESHOLD = 40;
        if (Math.abs(dy) < SWIPE_THRESHOLD) return;
        if (dy > 0) goTo(index + 1);
        else goTo(index - 1);
      },
      { passive: true }
    );

    // ---- Redimensionnement --------------------------------------------------
    // Tout est en vw/vh : pas de recalcul nécessaire, on réapplique juste la
    // position courante (utile si on franchit le breakpoint mobile).
    window.addEventListener('resize', () => {
      if (!isMobile()) applyPosition();
    });

    applyPosition();
    updateUI();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
