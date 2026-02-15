const nodes = Array.from(document.querySelectorAll('.reveal'));

if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          observer.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.14 }
  );

  nodes.forEach((node, index) => {
    node.style.transitionDelay = `${Math.min(index * 40, 280)}ms`;
    observer.observe(node);
  });
} else {
  nodes.forEach((node) => node.classList.add('visible'));
}
