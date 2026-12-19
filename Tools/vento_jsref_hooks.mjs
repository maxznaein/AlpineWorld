// Loaded by vento_jsref.py with `node --import`: lets the 2.10 src/*.js load outside the browser.
// When node can't find three.js, `three` and `three/addons/...` resolve to a stand-in that builds and calls
// without errors (good for the game logic the vento_*.py ports cover, not for real geometry).
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const stub = `
const make = () => { const f = function () {}; return new Proxy(f, {
  get: (t, k) => k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : k in t ? t[k] : (t[k] = make()),
  apply: () => make(), construct: () => make() }); };
const root = make();
export default root;
export const __any = root;
`;
const names = 'Vector2 Vector3 Vector4 Quaternion Euler Matrix3 Matrix4 Color Box3 Sphere Plane Ray Object3D Group Mesh InstancedMesh Points Line LineSegments Sprite BufferGeometry BufferAttribute InstancedBufferAttribute Float32BufferAttribute Uint16BufferAttribute Uint32BufferAttribute PlaneGeometry BoxGeometry SphereGeometry CylinderGeometry ConeGeometry TorusGeometry CapsuleGeometry CircleGeometry RingGeometry ExtrudeGeometry LatheGeometry TubeGeometry Shape Path CatmullRomCurve3 MeshStandardMaterial MeshBasicMaterial MeshLambertMaterial MeshPhongMaterial MeshPhysicalMaterial ShaderMaterial RawShaderMaterial PointsMaterial LineBasicMaterial SpriteMaterial Material Texture DataTexture CanvasTexture Scene PerspectiveCamera OrthographicCamera DirectionalLight AmbientLight HemisphereLight PointLight SpotLight Fog FogExp2 Clock MathUtils AdditiveBlending NormalBlending DoubleSide FrontSide BackSide RepeatWrapping ClampToEdgeWrapping LinearFilter NearestFilter LinearMipmapLinearFilter SRGBColorSpace RGBAFormat RedFormat FloatType UnsignedByteType HalfFloatType DynamicDrawUsage StaticDrawUsage Raycaster AnimationMixer AnimationClip Bone Skeleton SkinnedMesh InstancedBufferGeometry Uniform mergeGeometries mergeVertices toCreasedNormals'.split(' ');

const real = {};
export async function resolve(spec, ctx, next) {
  if (spec === 'three' || spec.startsWith('three/')) {
    const from = ctx.parentURL;   // read before next(), which may change ctx
    if (real[spec] !== false) {
      // ESM ignores NODE_PATH, so look there (and next to the importer) by hand
      const dirs = (process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean);
      for (const parent of [from, ...dirs.map(d => pathToFileURL(path.join(d, '..', 'x.mjs')).href)])
        try { return await next(spec, {...ctx, parentURL: parent}); } catch {}
      real[spec] = false;
    }
    // the stand-in exports whatever names the importing file asks this specifier for
    const want = new Set(names);
    try {
      const text = readFileSync(fileURLToPath(from), 'utf8');
      const quoted = spec.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
      for (const m of text.matchAll(new RegExp(`import\\s*\\{([^}]*)\\}\\s*from\\s*['"]${quoted}['"]`, 'g')))
        for (const n of m[1].split(',')) { const k = n.trim().split(/\s+as\s+/)[0]; if (k) want.add(k); }
      for (const m of text.matchAll(new RegExp(`import\\s*\\*\\s*as\\s*([\\w$]+)\\s*from\\s*['"]${quoted}['"]`, 'g')))
        for (const u of text.matchAll(new RegExp(`\\b${m[1]}\\.([A-Za-z_$][\\w$]*)`, 'g'))) want.add(u[1]);
    } catch {}
    return {url: 'vento-stub:three?' + encodeURIComponent(spec) + '&n=' + [...want].join(','), shortCircuit: true};
  }
  return next(spec, ctx);
}
export async function load(url, ctx, next) {
  if (url.startsWith('vento-stub:')) {
    const list = url.split('&n=')[1].split(',').filter(n => /^[A-Za-z_$][\w$]*$/.test(n));
    const body = stub + list.map(n => `export const ${n} = root.${n};`).join('\n');
    return {format: 'module', source: body, shortCircuit: true};
  }
  return next(url, ctx);
}
