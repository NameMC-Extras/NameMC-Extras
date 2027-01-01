// NameMC Extras replaces the viewer completely. Ignore only NameMC's
// `skin-viewer` registration while delegating every other custom element to the
// native registry. The server-rendered element and its texture metadata remain
// available, but its connectedCallback and dynamic renderer import never run.
if (!customElements.get('skin-viewer') && !window.__nmceNativeViewerBlocked) {
  const nativeDefine = customElements.define.bind(customElements);
  customElements.define = (name, constructor, options) => {
    if (name === 'skin-viewer') return;
    return nativeDefine(name, constructor, options);
  };
  window.__nmceNativeViewerBlocked = true;
}
