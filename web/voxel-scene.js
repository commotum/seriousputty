// World-space surfaces, shared by the depth-tested WebGL and software renderers.
const material = [[165,166,157],[191,192,182],[216,216,206]];
const background = [27,29,27];
const isoYaw = Math.PI / 4;
const isoPitch = Math.asin(1 / Math.sqrt(3));
const dot = (a,b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];

export function voxelMesh(bytes, frame, shape) {
  const [nx,ny,nz] = shape;
  const offset = frame*nx*ny*nz;
  function occupied(x,y,z) {
    if (x<0 || x>=nx || y<0 || y>=ny || z<0 || z>=nz) return false;
    const i = offset + (x*ny+y)*nz+z;
    return (bytes[i>>>3] >>> (i&7)) & 1;
  }
  const faces = [];
  for (let x=0; x<nx; x++) for (let y=0; y<ny; y++) for (let z=0; z<nz; z++) {
    if (!occupied(x,y,z)) continue;
    const origin = [x-nx/2,y-ny/2,z-nz/2];
    const center = origin.map(v => v+0.5);
    for (let axis=0; axis<3; axis++) for (const sign of [-1,1]) {
      const neighbor = [x,y,z];
      neighbor[axis] += sign;
      if (occupied(...neighbor)) continue;
      const corners = [[0,0],[1,0],[1,1],[0,1]].map(([a,b]) => {
        const point = [...origin];
        if (sign > 0) point[axis]++;
        point[(axis+1)%3] += a;
        point[(axis+2)%3] += b;
        return point;
      });
      faces.push({axis,sign,center,corners});
    }
  }
  return faces;
}

export function cameraBasis(yaw = isoYaw,pitch = isoPitch) {
  const x = Math.cos(yaw), y = Math.sin(yaw);
  const low = Math.cos(pitch), high = Math.sin(pitch);
  return {right:[y,-x,0], up:[-x*high,-y*high,low], eye:[x*low,y*low,high]};
}

function webGLRenderer(canvas,gl) {
  function compile(type,source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  const vert = compile(gl.VERTEX_SHADER,`
    attribute vec3 position, materialColor;
    uniform vec3 right, up, eye;
    uniform vec2 scale;
    varying lowp vec3 color;
    void main() {
      gl_Position = vec4(dot(position,right)*scale.x, dot(position,up)*scale.y, -dot(position,eye)/32.0, 1.0);
      color = materialColor;
    }`);
  const frag = compile(gl.FRAGMENT_SHADER,`
    precision mediump float;
    varying lowp vec3 color;
    void main() { gl_FragColor = vec4(color,1.0); }`);
  const program = gl.createProgram();
  gl.attachShader(program,vert);
  gl.attachShader(program,frag);
  gl.linkProgram(program);
  gl.deleteShader(vert);
  gl.deleteShader(frag);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  for (const [name,offset] of [["position",0],["materialColor",12]]) {
    const location = gl.getAttribLocation(program,name);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location,3,gl.FLOAT,false,24,offset);
  }
  const uniforms = Object.fromEntries(["right","up","eye","scale"].map(key => [key,gl.getUniformLocation(program,key)]));
  gl.enable(gl.DEPTH_TEST);
  gl.disable(gl.DITHER);
  gl.clearColor(...background.map(c=>c/255),1);
  let count = 0;
  return {
    setMesh(faces) {
      const vertices = [];
      for (const {axis,corners} of faces) {
        const rgb = material[axis].map(c=>c/255);
        for (const i of [0,1,2,0,2,3]) vertices.push(...corners[i],...rgb);
      }
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.DYNAMIC_DRAW);
      count = vertices.length/6;
    },
    draw(basis,unit) {
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      for (const key of ["right","up","eye"]) gl.uniform3fv(uniforms[key],basis[key]);
      gl.uniform2f(uniforms.scale,2*unit/canvas.width,2*unit/canvas.height);
      gl.drawArrays(gl.TRIANGLES,0,count);
    },
    dispose() {
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

// Rasterize the same quads if the browser cannot create a WebGL context.
// Integer scanline spans keep touching surfaces seamless.
export function softwareRenderer(canvas) {
  const ctx = canvas.getContext("2d");
  const rgba = rgb => new Uint32Array(new Uint8Array([...rgb,255]).buffer)[0];
  const shades = material.map(rgba);
  let mesh = [];
  return {
    setMesh(faces) { mesh = faces; },
    draw({right,up,eye},unit) {
      const {width,height} = canvas;
      const image = ctx.createImageData(width,height);
      const pixels = new Uint32Array(image.data.buffer);
      pixels.fill(rgba(background));
      const visible = mesh.filter(f=>f.sign*eye[f.axis]>0).sort((a,b)=>dot(a.center,eye)-dot(b.center,eye));
      for (const face of visible) {
        const points = face.corners.map(p=>[width/2+unit*dot(p,right), height/2-unit*dot(p,up)]);
        const ys = points.map(p=>p[1]);
        const end = Math.min(height,Math.ceil(Math.max(...ys)-0.5));
        for (let row=Math.max(0,Math.ceil(Math.min(...ys)-0.5)); row<end; row++) {
          const y = row+0.5;
          let left = width, rightmost = 0;
          for (let i=0; i<4; i++) {
            const [a,b] = [points[i],points[(i+1)%4]];
            if ((a[1]>y) === (b[1]>y)) continue;
            const x = a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]);
            left = Math.min(left,x);
            rightmost = Math.max(rightmost,x);
          }
          const x0 = Math.max(0,Math.ceil(left-0.5)), x1 = Math.min(width,Math.ceil(rightmost-0.5));
          if (x1>x0) pixels.fill(shades[face.axis],row*width+x0,row*width+x1);
        }
      }
      ctx.putImageData(image,0,0);
    },
    dispose() {},
  };
}

export function mountVoxelScene(host,bytes,shape,name,{preview = false, frame = 0, interactive = true} = {}) {
  let canvas = document.createElement("canvas");
  // Small index and comparison scenes share the mesh renderer without reserving a GPU context per seed.
  const gl = !preview && canvas.getContext("webgl",{alpha:false,antialias:true,depth:true});
  const lifetime = new AbortController();
  let renderer;
  if (gl) {
    try { renderer = webGLRenderer(canvas,gl); }
    catch (error) { console.warn("Using software voxel rendering",error); }
  }
  let yaw = isoYaw, pitch = isoPitch, drag = null, pending = 0;
  let moved = false;
  let faces = voxelMesh(bytes,frame,shape);
  function draw() {
    pending = 0;
    const box = host.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const ratio = Math.min(window.devicePixelRatio || 1,2, (renderer === fallback ? 640 : 1600)/Math.max(box.width,box.height));
    const w = Math.max(1,Math.round(box.width*ratio)), h = Math.max(1,Math.round(box.height*ratio));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const unit = Math.min(w,h)*0.82*Math.sqrt(1.5)/(2*Math.max(7,...shape));
    renderer.draw(cameraBasis(yaw,pitch),unit);
  }
  function redraw() { if (!pending) pending = requestAnimationFrame(draw); }
  function rotate(dx,dy) {
    yaw += dx;
    pitch = Math.max(-Math.PI/2+0.01, Math.min(Math.PI/2-0.01,pitch+dy));
    redraw();
  }
  function reset() { yaw=isoYaw; pitch=isoPitch; redraw(); }
  if (!interactive) {
    host.setAttribute("role","img");
    host.setAttribute("aria-label",name);
  } else {
    const events = {signal:lifetime.signal};
    const row = preview && host.closest("button,a,summary");
    const keyboard = row || host;
    if (row) {
      if (row.matches("a")) row.draggable = false;
      row.setAttribute("aria-description","Use arrow keys to rotate the 3D preview. Home resets it.");
      host.setAttribute("role","img");
      host.setAttribute("aria-label",name);
    } else {
      host.tabIndex = 0;
      host.setAttribute("role","group");
      host.setAttribute("aria-label",name + ". Drag or use arrow keys to rotate. Home resets the view.");
    }
    // Index previews allow taps to open their row and vertical swipes to scroll.
    if (!preview) host.addEventListener("touchstart",event => event.preventDefault(),{...events,passive:false});
    host.addEventListener("pointerdown",event => {
      if (event.button !== 0 || !event.isPrimary) return;
      moved = false;
      drag = {x:event.clientX,y:event.clientY};
      host.setPointerCapture(event.pointerId);
    },events);
    host.addEventListener("pointermove",event => {
      if (!drag || !host.hasPointerCapture(event.pointerId)) return;
      const dx = event.clientX-drag.x, dy = event.clientY-drag.y;
      if (preview && !moved && Math.hypot(dx,dy)<4) return;
      moved = true;
      rotate(dx*0.011,dy*0.011);
      drag = {x:event.clientX,y:event.clientY};
    },events);
    // Claim a horizontal orbit once it begins. Native taps and vertical page swipes stay available.
    if (preview) {
      let origin;
      host.addEventListener("touchstart",event => {
        const touch = event.touches[0];
        origin = [touch.clientX,touch.clientY];
      },{...events,passive:true});
      host.addEventListener("touchmove",event => {
        const touch = event.touches[0];
        if (origin && Math.abs(touch.clientX-origin[0]) > Math.abs(touch.clientY-origin[1]) && event.cancelable) {
          event.preventDefault();
        }
      },{...events,passive:false});
    }
    host.addEventListener("lostpointercapture",()=>{drag=null;},events);
    host.addEventListener("click",event => {
      if (moved && event.detail) {
        event.preventDefault();
        event.stopPropagation();
      }
      moved = false;
    },events);
    keyboard.addEventListener("keydown",event => {
      const steps = {ArrowLeft:[-0.15,0],ArrowRight:[0.15,0],ArrowUp:[0,0.15],ArrowDown:[0,-0.15]};
      if (event.key === "Home") { event.preventDefault(); reset(); }
      if (Object.hasOwn(steps,event.key)) { event.preventDefault(); rotate(...steps[event.key]); }
    },events);
  }
  let fallback;
  function useSoftware() {
    // A canvas that was bound to WebGL cannot subsequently acquire a 2D context.
    canvas = document.createElement("canvas");
    fallback = softwareRenderer(canvas);
    renderer = fallback;
    host.replaceChildren(canvas);
  }
  if (!renderer) useSoftware();
  else {
    canvas.addEventListener("webglcontextlost",() => {
      useSoftware(); renderer.setMesh(faces); redraw();
    },{once:true,signal:lifetime.signal});
    host.replaceChildren(canvas);
  }
  renderer.setMesh(faces);
  const observer = new ResizeObserver(redraw);
  observer.observe(host);
  redraw();
  return {
    reset,
    redraw,
    setFrame(t) {
      if (t === frame) return;
      frame=t;
      faces=voxelMesh(bytes,t,shape);
      renderer.setMesh(faces);
      redraw();
    },
    dispose() {
      lifetime.abort();
      observer.disconnect();
      cancelAnimationFrame(pending);
      renderer.dispose();
    },
  };
}
