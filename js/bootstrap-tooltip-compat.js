(() => {
  if (!document.documentElement.hasAttribute('data-theme')) return;

  const instances = new WeakMap();
  const activeInstances = new Set();

  class Tooltip {
    constructor(element, options = {}) {
      this.element = element;
      this.options = options;
      this.tooltip = null;
      this.show = this.show.bind(this);
      this.hide = this.hide.bind(this);
      this.onKeydown = this.onKeydown.bind(this);
      this.originalTitle = element.getAttribute('title') || '';
      if (this.originalTitle) {
        element.dataset.nmceTooltipTitle = this.originalTitle;
        element.removeAttribute('title');
      }
      element.addEventListener('pointerenter', this.show);
      element.addEventListener('pointerleave', this.hide);
      element.addEventListener('focusin', this.show);
      element.addEventListener('focusout', this.hide);
      element.addEventListener('keydown', this.onKeydown);
      instances.set(element, this);
    }

    static getInstance(element) {
      return instances.get(element) || null;
    }

    static getOrCreateInstance(element, options) {
      return Tooltip.getInstance(element) || new Tooltip(element, options);
    }

    content() {
      const configured = typeof this.options.title === 'function'
        ? this.options.title.call(this.element)
        : this.options.title;
      return configured
        || this.element.getAttribute('data-bs-title')
        || this.element.dataset.nmceTooltipTitle
        || this.originalTitle;
    }

    show() {
      const liveTitle = this.element.getAttribute('title');
      if (liveTitle) {
        this.originalTitle = liveTitle;
        this.element.dataset.nmceTooltipTitle = liveTitle;
        this.element.removeAttribute('title');
      }
      const content = this.content();
      if (!content || this.tooltip) return;
      const tooltip = document.createElement('div');
      tooltip.className = 'nmce-tooltip';
      tooltip.setAttribute('role', 'tooltip');
      const inner = document.createElement('div');
      inner.className = 'nmce-tooltip-inner';
      inner.textContent = content;
      tooltip.append(inner);
      document.body.append(tooltip);
      this.tooltip = tooltip;
      activeInstances.add(this);
      this.position();
      requestAnimationFrame(() => tooltip.classList.add('show'));
    }

    position() {
      if (!this.tooltip) return;
      const anchor = this.element.getBoundingClientRect();
      const tip = this.tooltip.getBoundingClientRect();
      const gap = 7;
      const requested = this.options.placement || this.element.dataset.bsPlacement || 'top';
      let placement = requested;
      if (placement === 'top' && anchor.top < tip.height + gap) placement = 'bottom';
      if (placement === 'bottom' && innerHeight - anchor.bottom < tip.height + gap) placement = 'top';
      let left = anchor.left + (anchor.width - tip.width) / 2;
      let top = placement === 'bottom' ? anchor.bottom + gap : anchor.top - tip.height - gap;
      if (placement === 'left') {
        left = anchor.left - tip.width - gap;
        top = anchor.top + (anchor.height - tip.height) / 2;
      } else if (placement === 'right') {
        left = anchor.right + gap;
        top = anchor.top + (anchor.height - tip.height) / 2;
      }
      left = Math.max(6, Math.min(left, innerWidth - tip.width - 6));
      top = Math.max(6, Math.min(top, innerHeight - tip.height - 6));
      this.tooltip.dataset.placement = placement;
      this.tooltip.style.left = `${left}px`;
      this.tooltip.style.top = `${top}px`;
    }

    hide() {
      const tooltip = this.tooltip;
      if (!tooltip) return;
      this.tooltip = null;
      activeInstances.delete(this);
      tooltip.classList.remove('show');
      tooltip.addEventListener('transitionend', () => tooltip.remove(), { once: true });
      setTimeout(() => tooltip.remove(), 180);
    }

    onKeydown(event) {
      if (event.key === 'Escape') this.hide();
    }

    update() {
      this.position();
    }

    dispose() {
      this.hide();
      this.element.removeEventListener('pointerenter', this.show);
      this.element.removeEventListener('pointerleave', this.hide);
      this.element.removeEventListener('focusin', this.show);
      this.element.removeEventListener('focusout', this.hide);
      this.element.removeEventListener('keydown', this.onKeydown);
      if (this.originalTitle) this.element.setAttribute('title', this.originalTitle);
      instances.delete(this.element);
    }
  }

  window.bootstrap ||= {};
  window.bootstrap.Tooltip ||= Tooltip;

  addEventListener('scroll', () => activeInstances.forEach(instance => instance.hide()), { capture: true, passive: true });
  addEventListener('resize', () => activeInstances.forEach(instance => instance.update()), { passive: true });

  const selector = '[data-bs-toggle="tooltip"], [data-toggle="tooltip"], [data-note]';
  const initialize = root => {
    if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return;
    if (root.matches?.(selector)) window.bootstrap.Tooltip.getOrCreateInstance(root);
    root.querySelectorAll?.(selector).forEach(element => window.bootstrap.Tooltip.getOrCreateInstance(element));
  };

  initialize(document);
  new MutationObserver(mutations => {
    mutations.forEach(mutation => mutation.addedNodes.forEach(initialize));
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
