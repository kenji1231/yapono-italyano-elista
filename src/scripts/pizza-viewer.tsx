import { Component, StrictMode, Suspense, useEffect, useMemo, useRef, type ComponentRef, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer, OrbitControls } from '@react-three/drei';
import { Mesh, Vector3, type Group } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

export type ViewAction = 'left' | 'right' | 'top' | 'angle';
type Commands = { act?: (action: ViewAction) => void };
type Viewer = { holder: HTMLElement; modelUrl: string; decoderPath: string; reduced: boolean; ready: () => void; failed: (cause?: unknown) => void };

class SceneBoundary extends Component<{ children: ReactNode; fail: (cause?: unknown) => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) { queueMicrotask(() => this.props.fail(error)); }
  render() { return this.state.failed ? null : this.props.children; }
}

const angled = [2.45, 2.95, 4.65] as const;
const yAxis = new Vector3(0, 1, 0);

function Orbit({ commands, reduced }: { commands: Commands; reduced: boolean }) {
  const ref = useRef<ComponentRef<typeof OrbitControls>>(null);
  const camera = useThree((state) => state.camera);
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    commands.act = (action) => {
      const controls = ref.current;
      if (!controls) return;
      if (action === 'top') camera.position.set(0, 5.85, 0.22);
      else if (action === 'angle') camera.position.set(...angled);
      else camera.position.applyAxisAngle(yAxis, action === 'left' ? -Math.PI / 5 : Math.PI / 5);
      controls.update();
      invalidate();
    };
    return () => { delete commands.act; };
  }, [camera, commands, invalidate]);

  return <OrbitControls ref={ref} target={[0, 0.09, 0]} enablePan={false} enableZoom={false}
    enableDamping={!reduced} dampingFactor={0.09} minPolarAngle={0.04} maxPolarAngle={1.44} />;
}

const models = new Map<string, Promise<Group>>();

function loadModel(url: string, decoderPath: string) {
  const existing = models.get(url);
  if (existing) return existing;
  const draco = new DRACOLoader().setDecoderPath(decoderPath).setDecoderConfig({ type: 'wasm' }).setWorkerLimit(1);
  const loaded = new GLTFLoader().setDRACOLoader(draco).loadAsync(url)
    .then(({ scene }) => scene)
    .finally(() => draco.dispose());
  models.set(url, loaded);
  void loaded.catch(() => { if (models.get(url) === loaded) models.delete(url); });
  return loaded;
}

function Model({ source, ready }: { source: Group; ready: () => void }) {
  const model = useMemo(() => {
    const clone = source.clone(true);
    clone.traverse((node) => {
      if (node instanceof Mesh) { node.castShadow = true; node.receiveShadow = true; }
    });
    return clone;
  }, [source]);
  const frames = useRef(0);
  useFrame((state) => {
    if (frames.current === 0) state.invalidate();
    else if (frames.current === 1) queueMicrotask(ready);
    if (frames.current <= 1) frames.current += 1;
  });
  return <group dispose={null}><primitive object={model} /></group>;
}


function WatchContext({ fail }: { fail: () => void }) {
  const canvas = useThree((state) => state.gl.domElement);
  useEffect(() => {
    const lost = () => queueMicrotask(fail);
    canvas.addEventListener('webglcontextlost', lost);
    return () => canvas.removeEventListener('webglcontextlost', lost);
  }, [canvas, fail]);
  return null;
}

export function mountPizzaViewer(options: Viewer) {
  const commands: Commands = {};
  const root = createRoot(options.holder, {
    onCaughtError: (error) => queueMicrotask(() => options.failed(error)),
    onUncaughtError: (error) => queueMicrotask(() => options.failed(error)),
  });
  let closed = false;
  void loadModel(options.modelUrl, options.decoderPath).then((source) => {
    if (closed) return;
    root.render(
    <StrictMode>
      <SceneBoundary fail={options.failed}>
        <Canvas shadows frameloop="demand" dpr={[1, 1.5]} camera={{ position: [...angled], fov: 34, near: 0.1, far: 30 }}
          gl={{ antialias: true, alpha: true, powerPreference: 'default' }}
          onCreated={({ gl }) => gl.setClearAlpha(0)} fallback={<span>В этом браузере нет поддержки canvas.</span>}>
          <color attach="background" args={['#47372e']} />
          <ambientLight intensity={0.55} />
          <directionalLight position={[3.5, 6, 4]} color="#fff4e3" intensity={2.18} castShadow
            shadow-mapSize={[1024, 1024]} shadow-camera-left={-2.35} shadow-camera-right={2.35}
            shadow-camera-top={2.35} shadow-camera-bottom={-2.35} shadow-normalBias={0.017} />
          <directionalLight position={[-3, 3, 0]} color="#dce8f7" intensity={0.48} />
          <Environment resolution={128} frames={1} environmentIntensity={0.7}>
            <Lightformer form="rect" intensity={3.5} color="#fff4df" scale={[5, 4, 1]} position={[1.3, 4.3, 2.5]} rotation={[1.1, 0, 0.1]} />
            <Lightformer form="rect" intensity={2.4} color="#e5edf8" scale={[4, 3, 1]} position={[-3, 2.2, 0]} rotation={[0, -Math.PI / 2, 0]} />
            <Lightformer form="rect" intensity={1.2} color="#ffdbad" scale={[3, 2, 1]} position={[0, 2, -3.2]} rotation={[0, Math.PI, 0]} />
          </Environment>
          <WatchContext fail={options.failed} />
          <Orbit commands={commands} reduced={options.reduced} />
          <Suspense fallback={null}>
            <Model source={source} ready={options.ready} />
            <ContactShadows position={[0, -0.02, 0]} scale={4.5} opacity={0.48} far={0.9}
              resolution={256} frames={2} blur={2.4} color="#130d09" />
          </Suspense>
        </Canvas>
      </SceneBoundary>
    </StrictMode>
  );
  }).catch((error: unknown) => { if (!closed) options.failed(error); });
  return { act: (action: ViewAction) => commands.act?.(action), close: () => { closed = true; root.unmount(); } };
}
