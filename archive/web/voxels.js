import { mountVoxelScene } from "./voxel-scene.js";

// Long lists and comparison tables only build meshes as they approach the viewport.
const visible = new IntersectionObserver(entries => {
  for (const {target,isIntersecting} of entries) {
    if (!isIntersecting || !target.isConnected) continue;
    target.mount();
    visible.unobserve(target);
  }
},{rootMargin:"160px"});

class VoxelPreview extends HTMLElement {
  connectedCallback() { visible.observe(this); }
  disconnectedCallback() {
    visible.unobserve(this);
    this.scene?.dispose();
    this.scene = null;
  }
  setFrame(t) {
    this.frame = t;
    this.scene?.setFrame(t);
  }
  mount() {
    if (!this.scene) this.scene = mountVoxelScene(this,this.bytes,this.shape,this.name,{preview:true,frame:this.frame,interactive:this.interactive});
  }
}
customElements.define("voxel-preview",VoxelPreview);

export function voxelPreview(bytes,shape,name,frame,interactive = true) {
  const preview = document.createElement("voxel-preview");
  Object.assign(preview,{bytes,shape,name:name + ", t = " + frame,frame,interactive});
  if (interactive) preview.title = "Drag to rotate";
  return preview;
}
