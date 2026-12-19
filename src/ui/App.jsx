import React, { useEffect, useMemo, useRef, useState } from "react";
import { Activity, AudioLines, CircleDot, Download, FileAudio, FolderOpen, Music2, Pause, Play, Settings2, Sparkles, Volume2 } from "lucide-react";
import * as THREE from "three";
import { analyzeAudioBuffer } from "../utils/audioAnalysis.js";

const fmt = (s) => `${Math.floor(s/60).toString().padStart(2,"0")}:${Math.floor(s%60).toString().padStart(2,"0")}`;

function PianoScene({ notes, time, duration, playing, onTime }) {
  const mount = useRef(null), rendererRef = useRef(null), sceneRef = useRef(null), cameraRef = useRef(null), raf = useRef(null);
  const noteMeshes = useRef([]);
  useEffect(() => {
    const el = mount.current; if (!el) return;
    const scene = new THREE.Scene(); scene.background = new THREE.Color("#090d16");
    scene.fog = new THREE.Fog("#090d16", 15, 42);
    const camera = new THREE.PerspectiveCamera(43, el.clientWidth/el.clientHeight, .1, 100);
    camera.position.set(0, 8, 17); camera.lookAt(0, 2, 0);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(el.clientWidth, el.clientHeight);
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    el.appendChild(renderer.domElement);
    scene.add(new THREE.AmbientLight(0x9db8ff, 1.5));
    const key = new THREE.DirectionalLight(0xffffff, 3); key.position.set(-4, 10, 8); key.castShadow = true; scene.add(key);
    const glow = new THREE.PointLight(0x388bff, 24, 28); glow.position.set(0, 4, 1); scene.add(glow);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(60,60), new THREE.MeshStandardMaterial({color:0x0b1322, roughness:.72, metalness:.25}));
    floor.rotation.x = -Math.PI/2; floor.position.y = -0.12; floor.receiveShadow = true; scene.add(floor);
    const piano = new THREE.Group(); piano.position.set(0,0,4); scene.add(piano);
    const whiteMat = new THREE.MeshStandardMaterial({color:0xe8edf7, roughness:.35, metalness:.12});
    const blackMat = new THREE.MeshStandardMaterial({color:0x111827, roughness:.22, metalness:.4});
    const whiteGeo = new THREE.BoxGeometry(.62,.24,2.1);
    const blackGeo = new THREE.BoxGeometry(.38,.34,1.25);
    const blackOffsets = [0,1,3,4,5];
    for(let i=0;i<24;i++){
      const k = new THREE.Mesh(whiteGeo, whiteMat.clone()); k.position.set((i-11.5)*.64, .05, 0); k.castShadow=true; k.receiveShadow=true; piano.add(k);
      if(blackOffsets.includes(i%7) && i<23){
        const b = new THREE.Mesh(blackGeo, blackMat); b.position.set((i-11.5)*.64+.32,.22,-.35); b.castShadow=true; piano.add(b);
      }
    }
    const railMat = new THREE.MeshStandardMaterial({color:0x20314e, metalness:.7, roughness:.28});
    for(let side of [-1,1]){
      const rail = new THREE.Mesh(new THREE.BoxGeometry(.12,.14,12), railMat);
      rail.position.set(side*8,2.2,-2); scene.add(rail);
    }
    sceneRef.current=scene; cameraRef.current=camera; rendererRef.current=renderer;
    const resize=()=>{ if(!el.clientWidth) return; camera.aspect=el.clientWidth/el.clientHeight; camera.updateProjectionMatrix(); renderer.setSize(el.clientWidth,el.clientHeight); };
    const obs=new ResizeObserver(resize); obs.observe(el);
    const loop=()=>{ raf.current=requestAnimationFrame(loop); renderer.render(scene,camera); };
    loop();
    return ()=>{ cancelAnimationFrame(raf.current); obs.disconnect(); renderer.dispose(); el.removeChild(renderer.domElement); };
  }, []);
  useEffect(() => {
    const scene=sceneRef.current; if(!scene) return;
    noteMeshes.current.forEach(m=>{scene.remove(m);m.geometry.dispose();m.material.dispose();});
    noteMeshes.current=[];
    const mat=new THREE.MeshStandardMaterial({color:0x38bdf8,emissive:0x0878c9,emissiveIntensity:1.4,metalness:.45,roughness:.25});
    const geo=new THREE.BoxGeometry(.42,.16,.9);
    notes.slice(0,3500).forEach(n=>{
      const mesh=new THREE.Mesh(geo,mat.clone());
      const midi=n.pitch ?? 60, x=((midi-60)%24-11.5)*.62;
      mesh.position.set(x, 1.4 + Math.min(12, Math.max(0,(n.start-time)*2.6)), -2);
      mesh.visible = n.start >= time-0.4 && n.start <= time+5;
      mesh.material.emissiveIntensity = n.start<=time && n.start+n.duration>time ? 3.2 : 1.2;
      scene.add(mesh); noteMeshes.current.push(mesh);
    });
  }, [notes, time]);
  return <div className="scene" ref={mount}><div className="sceneTag"><span className="liveDot"/>{playing?"APERÇU EN COURS":"APERÇU 3D"}</div><div className="sceneHint">Les notes détectées descendent vers le clavier</div></div>;
}

function App(){
  const [file,setFile]=useState(null), [audioUrl,setAudioUrl]=useState(""), [audioBuffer,setAudioBuffer]=useState(null);
  const [notes,setNotes]=useState([]), [duration,setDuration]=useState(0), [time,setTime]=useState(0);
  const [mode,setMode]=useState("piano"), [ratio,setRatio]=useState("9:16"), [quality,setQuality]=useState("1080p");
  const [status,setStatus]=useState("Importez une musique pour commencer"), [loading,setLoading]=useState(false), [playing,setPlaying]=useState(false);
  const [color,setColor]=useState("#38bdf8"), [speed,setSpeed]=useState(1);
  const audioRef=useRef(null), canvasRecorder=useRef(null), chunks=useRef([]);
  const detectedLabel=useMemo(()=>notes.length?`${notes.length.toLocaleString("fr-FR")} événements détectés`:"Aucune note analysée", [notes]);
  async function loadFile(f, path=null){
    if(!f) return;
    setLoading(true); setStatus("Chargement et analyse du fichier audio…");
    try{
      let url, buffer;
      if(path && window.pianoMotion?.readAudio){
        const b64=await window.pianoMotion.readAudio(path);
        const raw=atob(b64), arr=new Uint8Array(raw.length); for(let i=0;i<raw.length;i++)arr[i]=raw.charCodeAt(i);
        buffer=await new AudioContext().decodeAudioData(arr.buffer); url=URL.createObjectURL(new Blob([arr],{type:f.type||"audio/mpeg"}));
      } else {
        url=URL.createObjectURL(f); buffer=await new AudioContext().decodeAudioData(await f.arrayBuffer());
      }
      setFile({name:f.name, url}); setAudioUrl(url); setAudioBuffer(buffer); setDuration(buffer.duration); setTime(0); setPlaying(false);
      const found=analyzeAudioBuffer(buffer);
      setNotes(found); setStatus(`${found.length} événements approximatifs détectés. Vérifiez la transcription avant export.`);
    }catch(e){setStatus("Impossible de lire ce fichier : "+e.message);}
    setLoading(false);
  }
  async function browse(){
    if(window.pianoMotion?.chooseAudio){
      const path=await window.pianoMotion.chooseAudio(); if(path){const name=path.split(/[\\/]/).pop(); await loadFile({name,type:"audio/mpeg"},path);}
    }else document.getElementById("fileInput").click();
  }
  useEffect(()=>{
    const a=audioRef.current; if(!a) return;
    const tick=()=>setTime(a.currentTime); const ended=()=>setPlaying(false);
    a.addEventListener("timeupdate",tick);a.addEventListener("ended",ended);
    return()=>{a.removeEventListener("timeupdate",tick);a.removeEventListener("ended",ended);};
  },[audioUrl]);
  async function togglePlay(){
    const a=audioRef.current;if(!a)return;
    if(playing){a.pause();setPlaying(false);}else{await a.play();setPlaying(true);}
  }
  function exportVideo(){
    const a=audioRef.current, scene=document.querySelector(".scene canvas");
    if(!a||!scene){setStatus("Importez une musique avant l'export.");return;}
    const stream=scene.captureStream(30);
    const audioCtx=new AudioContext(), source=audioCtx.createMediaElementSource(a), dest=audioCtx.createMediaStreamDestination();
    source.connect(dest); source.connect(audioCtx.destination); dest.stream.getAudioTracks().forEach(t=>stream.addTrack(t));
    const mime=MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")?"video/webm;codecs=vp9,opus":"video/webm";
    const rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:quality==="4K"?18000000:8000000});
    chunks.current=[];rec.ondataavailable=e=>{if(e.data.size)chunks.current.push(e.data);};
    rec.onstop=()=>{const blob=new Blob(chunks.current,{type:"video/webm"}),url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download=`PianoMotion-${mode}-${ratio.replace(":","x")}.webm`;link.click();setStatus("Aperçu vidéo exporté en WebM. La conversion MP4 sera ajoutée dans la prochaine version.");source.disconnect();audioCtx.close();};
    rec.start();a.currentTime=0;a.play();setPlaying(true);setStatus("Enregistrement de l'aperçu en cours… Laissez la musique se terminer.");a.onended=()=>{rec.stop();setPlaying(false);};
  }
  return <div className="app">
    <header className="topbar"><div className="brand"><div className="brandIcon"><Music2 size={22}/></div><div><b>PIANOMOTION <span>STUDIO</span></b><small>GÉNÉRATEUR DE VIDÉOS MUSICALES</small></div></div><div className="topRight"><span className="statusPill"><i/> MOTEUR 3D PRÊT</span><button className="iconBtn" title="Paramètres"><Settings2 size={18}/></button></div></header>
    <main className="layout">
      <aside className="sidebar">
        <div className="sectionTitle">PROJET</div>
        <button className="importCard" onClick={browse}><FolderOpen size={25}/><b>Importer une musique</b><small>MP3 · WAV · OGG · M4A</small></button>
        <input id="fileInput" type="file" accept="audio/*" hidden onChange={e=>loadFile(e.target.files?.[0])}/>
        {file&&<div className="fileCard"><FileAudio size={18}/><div><b>{file.name}</b><small>{fmt(duration)} · {detectedLabel}</small></div></div>}
        <div className="sectionTitle">UNIVERS VISUEL</div>
        <button className={`modeCard ${mode==="piano"?"selected":""}`} onClick={()=>setMode("piano")}><div className="modeIcon pianoIcon"><Music2/></div><div><b>Piano 3D</b><small>Clavier large et notes descendantes</small></div></button>
        <button className={`modeCard ${mode==="marble"?"selected":""}`} onClick={()=>setMode("marble")}><div className="modeIcon marbleIcon"><CircleDot/></div><div><b>Marble Motion</b><small>Boules, barres et parcours courbes</small></div></button>
        <div className="sectionTitle">FORMAT VIDÉO</div>
        <div className="segmented"><button className={ratio==="9:16"?"active":""} onClick={()=>setRatio("9:16")}>9:16 vertical</button><button className={ratio==="16:9"?"active":""} onClick={()=>setRatio("16:9")}>16:9 paysage</button></div>
        <div className="sectionTitle">QUALITÉ</div>
        <select value={quality} onChange={e=>setQuality(e.target.value)}><option>720p</option><option>1080p</option><option>4K</option></select>
        <div className="sectionTitle">PERSONNALISATION</div>
        <label className="controlLabel">Couleur des notes <input type="color" value={color} onChange={e=>setColor(e.target.value)}/></label>
        <label className="controlLabel">Vitesse animation <b>{speed.toFixed(1)}×</b><input type="range" min="0.5" max="1.5" step="0.1" value={speed} onChange={e=>setSpeed(Number(e.target.value))}/></label>
        <div className="sidebarFoot">PianoMotion Studio <span>Prototype 0.1.0</span></div>
      </aside>
      <section className="workspace">
        <div className="workspaceHead"><div><h1>Studio de création</h1><p>Transformez votre musique en animation synchronisée.</p></div><div className="headActions"><span className="analysisStatus"><Activity size={15}/>{loading?"ANALYSE…":detectedLabel}</span><button className="primaryBtn" onClick={exportVideo} disabled={!file||loading}><Download size={16}/> Exporter l'aperçu</button></div></div>
        <div className={`previewFrame ${ratio==="9:16"?"verticalPreview":"widePreview"}`}><PianoScene notes={notes} time={time} duration={duration} playing={playing} onTime={setTime}/><div className="previewOverlay"><span>{mode==="piano"?"PIANO 3D · DEUX MAINS (APERÇU CLAVIER)":"MARBLE MOTION · BARRES MUSICALES"}</span><span>{ratio}</span></div></div>
        <div className="transport"><button className="playBtn" onClick={togglePlay} disabled={!file}>{playing?<Pause size={19}/>:<Play size={19} fill="currentColor"/>}</button><div className="timeRead">{fmt(time)} <span>/ {fmt(duration)}</span></div><input className="seek" type="range" min="0" max={Math.max(duration,.01)} step=".01" value={time} onChange={e=>{const t=Number(e.target.value);setTime(t);if(audioRef.current)audioRef.current.currentTime=t;}}/><Volume2 size={17}/></div>
        <div className="timeline"><div className="timelineHead"><b><AudioLines size={16}/> PISTE MUSICALE</b><span>{detectedLabel}</span></div><div className="noteLane">{notes.slice(0,500).map((n,i)=><i key={i} style={{left:`${duration?n.start/duration*100:0}%`,width:`${Math.max(.18,n.duration/duration*100)}%`,background:color}}/>)}<div className="playhead" style={{left:`${duration?time/duration*100:0}%`}}/></div></div>
        <div className="bottomInfo"><Sparkles size={16}/><span>{status}</span></div>
        {audioUrl&&<audio ref={audioRef} src={audioUrl} onLoadedMetadata={e=>setDuration(e.currentTarget.duration)}/>}
      </section>
    </main>
  </div>;
}
export default App;
