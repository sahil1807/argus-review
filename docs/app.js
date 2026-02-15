const revealNodes = Array.from(document.querySelectorAll('.reveal'));

if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('visible');
        observer.unobserve(entry.target);
      }
    },
    { threshold: 0.16 }
  );

  revealNodes.forEach((node, idx) => {
    node.style.transitionDelay = `${Math.min(idx * 35, 280)}ms`;
    observer.observe(node);
  });
} else {
  revealNodes.forEach((node) => node.classList.add('visible'));
}

const tabButtons = Array.from(document.querySelectorAll('.tab'));
const tabPanels = Array.from(document.querySelectorAll('[data-panel]'));
let activeTab = 'terminal';

function activateTab(nextTab) {
  activeTab = nextTab;

  tabButtons.forEach((btn) => {
    const isActive = btn.dataset.tab === nextTab;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-selected', String(isActive));
  });

  tabPanels.forEach((panel) => {
    panel.classList.toggle('is-hidden', panel.dataset.panel !== nextTab);
  });
}

tabButtons.forEach((btn) => {
  btn.addEventListener('click', () => activateTab(btn.dataset.tab));
});

let tabTimer = setInterval(() => {
  activateTab(activeTab === 'terminal' ? 'vscode' : 'terminal');
}, 4200);

const heroPanel = document.querySelector('.hero-panel');
if (heroPanel) {
  heroPanel.addEventListener('mouseenter', () => clearInterval(tabTimer));
  heroPanel.addEventListener('mouseleave', () => {
    clearInterval(tabTimer);
    tabTimer = setInterval(() => {
      activateTab(activeTab === 'terminal' ? 'vscode' : 'terminal');
    }, 4200);
  });
}

const root = document.documentElement;
window.addEventListener('pointermove', (event) => {
  const x = event.clientX / window.innerWidth - 0.5;
  const y = event.clientY / window.innerHeight - 0.5;
  root.style.setProperty('--mx', x.toFixed(3));
  root.style.setProperty('--my', y.toFixed(3));
});
