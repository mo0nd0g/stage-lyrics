
const $=id=>document.getElementById(id);
const KEY="stage-lyrics-v1";
let data=load(), currentSet=data.setlists[0]?.id||null, currentSong=null, editingId=null, editingSetlistId=null, scrollTimer=null, wakeLock=null;
let stageFontScale=Number.isFinite(data.stageFontScale)?Math.min(1.2,Math.max(.65,data.stageFontScale)):.9;
data.stageFontScale=stageFontScale;

function uid(){return Math.random().toString(36).slice(2,10)}

function load(){
  try{
    const d=JSON.parse(localStorage.getItem(KEY));
    if(d && Array.isArray(d.setlists))return d;
  }catch(e){}
  return {setlists:[]};
}

function save(){localStorage.setItem(KEY,JSON.stringify(data))}
const MEDIA_DB="stage-lyrics-media-v1";let mediaDbPromise=null,editorRange=null,selectedEditorImage=null,editorObjectUrls=[];
function openMediaDb(){if(!("indexedDB"in window))return Promise.reject(new Error("Image storage is not available in this browser."));if(!mediaDbPromise)mediaDbPromise=new Promise((resolve,reject)=>{const r=indexedDB.open(MEDIA_DB,1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains("images"))r.result.createObjectStore("images",{keyPath:"id"})};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});return mediaDbPromise}
async function mediaPut(id,blob){const db=await openMediaDb();return new Promise((resolve,reject)=>{const tx=db.transaction("images","readwrite");tx.objectStore("images").put({id,blob,type:blob.type||"image/jpeg"});tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)})}
async function mediaGet(id){const db=await openMediaDb();return new Promise((resolve,reject)=>{const r=db.transaction("images","readonly").objectStore("images").get(id);r.onsuccess=()=>resolve(r.result?.blob||null);r.onerror=()=>reject(r.error)})}
async function mediaAll(){const db=await openMediaDb();return new Promise((resolve,reject)=>{const r=db.transaction("images","readonly").objectStore("images").getAll();r.onsuccess=()=>resolve(r.result||[]);r.onerror=()=>reject(r.error)})}
function releaseEditorUrls(){editorObjectUrls.forEach(URL.revokeObjectURL);editorObjectUrls=[]}
function revokeRenderUrls(el){(el._mediaUrls||[]).forEach(URL.revokeObjectURL);el._mediaUrls=[]}
async function renderSongContent(el,x){revokeRenderUrls(el);el.replaceChildren();const blocks=Array.isArray(x?.content)?x.content:[{type:"text",text:x?.lyrics||""}];for(const block of blocks){if(block.type==="image"&&block.id){const img=document.createElement("img");img.alt="Song image";img.className="stage-content-image"+(block.mode==="fullscreen"?" fullscreen":"");try{const blob=await mediaGet(block.id);if(blob){const url=URL.createObjectURL(blob);el._mediaUrls.push(url);img.src=url}else img.alt="Image unavailable — restore from a backup"}catch(e){img.alt="Image unavailable"}el.append(img)}else if(block.type==="text"&&block.text){const t=document.createElement("div");t.className="lyrics-content-text stage-content-text";t.textContent=block.text;el.append(t)}}if(!blocks.length)el.textContent=x?.lyrics||""}
function cleanBlocksFromEditor(){const blocks=[];let text="";const flush=()=>{if(text){blocks.push({type:"text",text});text=""}};const walk=node=>{if(node.nodeType===Node.TEXT_NODE){text+=node.nodeValue||"";return}if(node.nodeType!==Node.ELEMENT_NODE)return;if(node.tagName==="IMG"){flush();blocks.push({type:"image",id:node.dataset.mediaId,mode:node.dataset.mode==="fullscreen"?"fullscreen":"inline"});return}if(node.tagName==="BR"){text+="\\n";return}const block=["DIV","P","LI"].includes(node.tagName);for(const child of node.childNodes)walk(child);if(block)text+="\\n"};for(const node of $("songEditor").childNodes)walk(node);flush();while(blocks.length&&blocks[blocks.length-1].type==="text")blocks[blocks.length-1].text=blocks[blocks.length-1].text.replace(/\\n+$/,"");return blocks.filter(b=>b.type==="image"||b.text)}
function captureEditorRange(){const s=window.getSelection();if(s&&s.rangeCount){const r=s.getRangeAt(0);if($("songEditor").contains(r.commonAncestorContainer))editorRange=r.cloneRange()}}
function insertEditorImage(blob,id){const ed=$("songEditor");ed.focus();const img=document.createElement("img");img.dataset.mediaId=id;img.dataset.mode="inline";img.alt="Inserted song image";img.contentEditable="false";const url=URL.createObjectURL(blob);editorObjectUrls.push(url);img.src=url;let r=editorRange;if(!r||!ed.contains(r.commonAncestorContainer)){r=document.createRange();r.selectNodeContents(ed);r.collapse(false)}r.deleteContents();r.insertNode(img);const space=document.createTextNode(" ");img.after(space);r.setStartAfter(space);r.collapse(true);const s=window.getSelection();s.removeAllRanges();s.addRange(r);editorRange=r.cloneRange();selectedEditorImage=img;ed.querySelectorAll("img").forEach(i=>i.classList.toggle("selected",i===img));$("imageMode").disabled=false;$("imageMode").textContent="Image: inline";}

function updateStageFontSize(){
  const scale=stageFontScale;
  $("stageLyrics").style.fontSize=`clamp(${(27*scale).toFixed(1)}px, ${(4.6*scale).toFixed(2)}vw, ${(64*scale).toFixed(1)}px)`;
  $("stageFontValue").textContent=`${Math.round(scale*100)}%`;
  $("stageFontDown").disabled=scale<=.65;
  $("stageFontUp").disabled=scale>=1.2;
}

function changeStageFontSize(amount){
  stageFontScale=Math.min(1.2,Math.max(.65,Math.round((stageFontScale+amount)*100)/100));
  data.stageFontScale=stageFontScale;
  save();
  updateStageFontSize();
}

$("stageFontDown").onclick=()=>changeStageFontSize(-.05);
$("stageFontUp").onclick=()=>changeStageFontSize(.05);


function showHome(){
  if(scrollTimer)stopScroll();
  $("editorScreen").classList.add("hidden");
  $("homeScreen").classList.remove("hidden");
  $("backHome").classList.add("hidden");
  $("stageBtn").classList.add("hidden");
  renderHome();
}

function openSetlistById(id){
  const selected=data.setlists.find(x=>x.id===id);
  if(!selected)return;
  currentSet=selected.id;
  currentSong=selected.songs[0]?.id||null;
  $("homeScreen").classList.add("hidden");
  $("editorScreen").classList.remove("hidden");
  $("backHome").classList.remove("hidden");
  $("stageBtn").classList.remove("hidden");
  render();
}

function renderHome(){
  const container=$("homeSetlists");
  container.innerHTML="";
  if(!data.setlists.length){
    const empty=document.createElement("div");
    empty.className="home-empty";
    const title=document.createElement("strong");
    title.textContent="No setlists yet";
    const message=document.createElement("span");
    message.textContent="Create your first setlist to start adding songs.";
    empty.append(title,message);
    container.append(empty);
    return;
  }
  data.setlists.forEach((item,index)=>{
    const card=document.createElement("div");
    card.className="home-setlist-card";
    card.dataset.setlistId=item.id;

    const handle=document.createElement("span");
    handle.className="home-drag-handle";
    handle.textContent="⠿";
    handle.title="Drag to reorder setlists";
    handle.setAttribute("aria-label","Drag "+item.name+" to reorder");
    handle.draggable=true;
    handle.addEventListener("dragstart",e=>{
      e.dataTransfer.effectAllowed="move";
      e.dataTransfer.setData("text/plain",item.id);
      card.style.opacity=".45";
    });
    handle.addEventListener("dragend",()=>{card.style.opacity="1"});

    const open=document.createElement("button");
    open.type="button";
    open.className="home-setlist-open";
    const details=document.createElement("span");
    details.className="home-setlist-details";
    const name=document.createElement("strong");
    name.textContent=item.name;
    const count=document.createElement("span");
    count.textContent=item.songs.length+" "+(item.songs.length===1?"song":"songs");
    details.append(name,count);
    const arrow=document.createElement("span");
    arrow.className="home-open-arrow";
    arrow.textContent="→";
    open.append(details,arrow);
    open.addEventListener("click",()=>openSetlistById(item.id));

    const actions=document.createElement("div");
    actions.className="home-setlist-actions";
    const edit=document.createElement("button");
    edit.type="button";
    edit.className="home-icon-button";
    edit.textContent="✎";
    edit.title="Edit setlist name";
    edit.setAttribute("aria-label","Edit "+item.name);
    edit.onclick=()=>openSetlist(true,item.id);
    const remove=document.createElement("button");
    remove.type="button";
    remove.className="home-icon-button home-delete-button";
    remove.textContent="×";
    remove.title="Delete setlist";
    remove.setAttribute("aria-label","Delete "+item.name);
    remove.onclick=()=>deleteSetlist(item.id);
    const moveControls=document.createElement("span");
    moveControls.className="home-move-controls";
    const up=document.createElement("button");
    up.type="button";
    up.className="home-icon-button home-move-button";
    up.textContent="▲";
    up.title="Move setlist up";
    up.disabled=index===0;
    up.onclick=()=>{if(index>0)reorderSetlist(item.id,data.setlists[index-1].id)};
    const down=document.createElement("button");
    down.type="button";
    down.className="home-icon-button home-move-button";
    down.textContent="▼";
    down.title="Move setlist down";
    down.disabled=index===data.setlists.length-1;
    down.onclick=()=>{if(index<data.setlists.length-1)reorderSetlist(item.id,data.setlists[index+1].id)};
    moveControls.append(up,down);
    actions.append(edit,remove,moveControls);
    card.append(handle,open,actions);
    card.addEventListener("dragover",e=>{e.preventDefault();e.dataTransfer.dropEffect="move"});
    card.addEventListener("drop",e=>{e.preventDefault();reorderSetlist(e.dataTransfer.getData("text/plain"),item.id)});
    container.append(card);
  });
}

function setlist(){return data.setlists.find(s=>s.id===currentSet)}
function song(){return setlist()?.songs.find(s=>s.id===currentSong)}

function reorderSong(fromId,toId){
  const s=setlist();
  if(!s||!fromId||!toId||fromId===toId)return;
  const from=s.songs.findIndex(x=>x.id===fromId);
  const to=s.songs.findIndex(x=>x.id===toId);
  if(from<0||to<0)return;
  const [item]=s.songs.splice(from,1);
  s.songs.splice(to,0,item);
  save();
  render();
}

function render(){
  const s=setlist();
  if(!s){showHome();return;}

  $("songs").innerHTML="";
  if(s.songs.length){
    s.songs.forEach((x,index)=>{
      const row=document.createElement("div");
      row.className="song-row";
      row.style.display="flex";
      row.style.alignItems="center";
      row.style.gap="6px";
      row.style.marginBottom="6px";
      row.draggable=false;
      row.dataset.songId=x.id;
      row.title="Use the handle to drag and reorder";

      const handle=document.createElement("span");
      handle.textContent="⠿";
      handle.title="Drag to reorder";
      handle.setAttribute("aria-label",`Drag ${x.title} to reorder`);
      handle.draggable=true;
      handle.style.cursor="grab";
      handle.style.color="#fff";
      handle.style.fontSize="23px";
      handle.style.fontWeight="800";
      handle.style.padding="0 5px";
      handle.style.userSelect="none";
      handle.addEventListener("dragstart",e=>{
        e.dataTransfer.effectAllowed="move";
        e.dataTransfer.setData("text/plain",x.id);
        row.style.opacity=".45";
      });
      handle.addEventListener("dragend",()=>{row.style.opacity="1"});

      const b=document.createElement("button");
      b.type="button";
      b.className="song-item"+(x.id===currentSong?" active":"");
      b.textContent=x.title;
      b.style.flex="1";
      b.style.minWidth="0";
      b.onclick=()=>{currentSong=x.id;render()};

      const controls=document.createElement("div");
      controls.style.display="flex";
      controls.style.flexDirection="column";
      controls.style.flex="0 0 18px";
      controls.style.gap="1px";
      controls.style.alignItems="center";

      const up=document.createElement("button");
      up.type="button";
      up.textContent="▲";
      up.title="Move song up";
      up.setAttribute("aria-label",`Move ${x.title} up`);
      up.disabled=index===0;
      up.onclick=e=>{
        e.stopPropagation();
        if(index>0)reorderSong(x.id,s.songs[index-1].id);
      };

      const down=document.createElement("button");
      down.type="button";
      down.textContent="▼";
      down.title="Move song down";
      down.setAttribute("aria-label",`Move ${x.title} down`);
      down.disabled=index===s.songs.length-1;
      down.onclick=e=>{
        e.stopPropagation();
        if(index<s.songs.length-1)reorderSong(x.id,s.songs[index+1].id);
      };

      [up,down].forEach(control=>{
        control.style.minWidth="18px";
        control.style.width="18px";
        control.style.padding="0";
        control.style.height="12px";
        control.style.color="#fff";
        control.style.background="transparent";
        control.style.border="0";
        control.style.fontWeight="800";
        control.style.fontSize="9px";
        control.style.lineHeight="1";
        control.style.cursor=control.disabled?"default":"pointer";
        control.style.opacity=control.disabled?".3":"1";
      });

      controls.append(up,down);
      row.append(handle,b,controls);
      row.addEventListener("dragover",e=>{
        e.preventDefault();
        e.dataTransfer.dropEffect="move";
      });
      row.addEventListener("drop",e=>{
        e.preventDefault();
        reorderSong(e.dataTransfer.getData("text/plain"),x.id);
      });
      $("songs").append(row);
    });
  }else{
    $("songs").innerHTML='<div class="empty">No songs in this setlist yet. Use + to add your first song.</div>';
  }

  const current=s.songs.find(x=>x.id===currentSong);
  if(!current&&s.songs.length)currentSong=s.songs[0].id;
  const active=s.songs.find(x=>x.id===currentSong);
  $("currentSetlistName").textContent=s.name||"SETLIST";
  $("songTitle").textContent=active?.title||"No song selected";
  renderSongContent($("lyrics"),active||{lyrics:"Add a song to get started."});
  $("stageSongName").textContent=active?.title||"STAGE LYRICS";
  renderSongContent($("stageLyrics"),active||{lyrics:"Add a song to get started."});
  updateMetronomeControls(active);
  updateStageNavigation();
  updateStageFontSize();
  const has=!!active;
  $("editSong").disabled=!has;
  $("deleteSong").disabled=!has;
  $("prevSong").disabled=!has;
  $("nextSong").disabled=!has;
}

function updateStageNavigation(){
  const songs=setlist()?.songs||[];
  const index=songs.findIndex(x=>x.id===currentSong);
  const previous=songs.length? songs[(index-1+songs.length)%songs.length]:null;
  const next=songs.length? songs[(index+1)%songs.length]:null;
  const previousTitle=previous?.title||"Previous";
  const nextTitle=next?.title||"Next";
  $("stagePrev").textContent=`← ${previousTitle}`;
  $("stageNext").textContent=`${nextTitle} →`;
  $("stagePrev").title=previous? `Previous song: ${previous.title}` : "Previous song";
  $("stageNext").title=next? `Next song: ${next.title}` : "Next song";
}

function reorderSetlist(fromId,toId){
  if(!fromId||!toId||fromId===toId)return;
  const from=data.setlists.findIndex(x=>x.id===fromId);
  const to=data.setlists.findIndex(x=>x.id===toId);
  if(from<0||to<0)return;
  const [item]=data.setlists.splice(from,1);
  data.setlists.splice(to,0,item);
  save();
  renderHome();
}

function openSetlist(edit=false,setlistId=currentSet){
  const existing=edit?data.setlists.find(x=>x.id===setlistId):null;
  editingSetlistId=existing?.id||null;
  $("setlistDialogTitle").textContent=edit?"Edit setlist":"New setlist";
  $("setlistName").value=existing?.name||"";
  $("saveSetlist").textContent=edit?"Save changes":"Create";
  $("setlistDialog").showModal();
  $("setlistName").focus();
}

$("addSetlist").onclick=()=>openSetlist(false);
$("backHome").onclick=showHome;

function deleteSetlist(id){
  const selected=data.setlists.find(x=>x.id===id);
  if(!selected)return;
  if(!confirm('Delete setlist "'+selected.name+'" and all its songs? This cannot be undone unless you have a backup.'))return;
  data.setlists=data.setlists.filter(x=>x.id!==id);
  if(currentSet===id){currentSet=null;currentSong=null;}
  save();
  showHome();
}

$("saveSetlist").onclick=e=>{
  e.preventDefault();
  const name=$("setlistName").value.trim();
  if(!name)return;
  const existing=data.setlists.find(x=>x.id===editingSetlistId);
  if(existing){
    existing.name=name;
  }else{
    data.setlists.push({id:uid(),name,songs:[]});
  }
  editingSetlistId=null;
  save();
  $("setlistDialog").close();
  renderHome();
};

async function openSong(edit=false){
  const x=edit?song():null;editingId=x?.id||null;$("songDialogTitle").textContent=edit?"Edit song":"Add song";$("songName").value=x?.title||"";
  releaseEditorUrls();selectedEditorImage=null;editorRange=null;$("imageMode").disabled=true;$("imageMode").textContent="Image: inline";
  await renderSongContent($("songEditor"),x||{lyrics:""});$("songDialog").showModal();$("songName").focus();
}
$("songEditor").addEventListener("paste",e=>{e.preventDefault();const text=e.clipboardData?.getData("text/plain")||"";document.execCommand("insertText",false,text);captureEditorRange()});
$("songEditor").addEventListener("keyup",captureEditorRange);$("songEditor").addEventListener("mouseup",captureEditorRange);$("songEditor").addEventListener("input",captureEditorRange);
$("songEditor").addEventListener("click",e=>{const img=e.target.closest("img");selectedEditorImage=img||null;$("songEditor").querySelectorAll("img").forEach(i=>i.classList.toggle("selected",i===img));$("imageMode").disabled=!img;$("imageMode").textContent="Image: "+(img?.dataset.mode==="fullscreen"?"fullscreen":"inline");captureEditorRange()});
$("insertImage").onclick=()=>{captureEditorRange();$("imageFile").click()};
$("imageFile").onchange=async e=>{const f=e.target.files?.[0];if(!f)return;try{if(!f.type.startsWith("image/"))throw new Error("Please choose an image file.");if(f.size>15*1024*1024)throw new Error("This image is larger than 15 MB. Please choose a smaller image.");const id=uid();await mediaPut(id,f);insertEditorImage(f,id)}catch(err){alert(err.message||"Could not add this image.")}finally{e.target.value=""}};
$("imageMode").onclick=()=>{if(!selectedEditorImage)return;selectedEditorImage.dataset.mode=selectedEditorImage.dataset.mode==="fullscreen"?"inline":"fullscreen";$("imageMode").textContent="Image: "+selectedEditorImage.dataset.mode};
$("songDialog").addEventListener("close",releaseEditorUrls);
$("addSong").onclick=()=>{
  if(!setlist()){
    showHome();
    return;
  }
  openSong();
};

$("editSong").onclick=()=>openSong(true);

$("saveSong").onclick=e=>{e.preventDefault();const title=$("songName").value.trim();if(!title)return;const s=setlist();if(!s)return;const content=cleanBlocksFromEditor();const lyrics=content.filter(b=>b.type==="text").map(b=>b.text).join("");let x=s.songs.find(v=>v.id===editingId);if(x){x.title=title;x.lyrics=lyrics;x.content=content}else{x={id:uid(),title,lyrics,content};s.songs.push(x)}currentSong=x.id;save();$("songDialog").close();render()};

$("deleteSong").onclick=()=>{
  const s=setlist();
  if(!s||!song()||!confirm("Delete this song?"))return;
  s.songs=s.songs.filter(x=>x.id!==currentSong);
  currentSong=s.songs[0]?.id||null;
  save();
  render();
};

function move(dir){
  const s=setlist();
  if(!s?.songs.length)return;
  let i=s.songs.findIndex(x=>x.id===currentSong);
  i=(i+dir+s.songs.length)%s.songs.length;
  stopMetronome();currentSong=s.songs[i].id;
  render();
  $("lyrics").scrollTop=0;
  $("stageLyrics").scrollTop=0;
}

$("prevSong").onclick=()=>move(-1);
$("nextSong").onclick=()=>move(1);
$("stagePrev").onclick=()=>move(-1);
$("stageNext").onclick=()=>move(1);

let speed=3,autoCollapsedMetronome=false;

function stopScroll(){
  if(scrollTimer)clearInterval(scrollTimer);
  scrollTimer=null;
  $("scrollToggle").textContent="Start scrolling";
  $("stageScroll").textContent="Start scrolling";
}

function startScroll(){
  stopScroll();
  scrollTimer=setInterval(()=>{
    const el=$("stageOverlay").hidden?$("lyrics"):$("stageLyrics");
    el.scrollTop+=speed*.45;
  },40);
  $("scrollToggle").textContent="Pause scrolling";
  $("stageScroll").textContent="Pause scrolling";
  if(!$("stageOverlay").hidden){
    const panel=$("metronomePanel");
    if(panel.open){
      autoCollapsedMetronome=true;
      panel.open=false;
      panel.removeAttribute("open");
      updateMetronomeCompactStop();
    }
  }
}

function toggleScroll(){scrollTimer?stopScroll():startScroll()}

$("scrollToggle").onclick=toggleScroll;
$("stageScroll").onclick=toggleScroll;

function setScrollSpeed(value){
  speed=Math.max(1,Math.min(10,Number(value)||1));
  $("scrollSpeed").value=String(speed);
  $("speedValue").textContent=String(speed);
  $("stageScrollSpeed").value=String(speed);
  $("stageSpeedValue").textContent=String(speed);
}

$("scrollSpeed").oninput=e=>setScrollSpeed(e.target.value);
$("stageScrollSpeed").oninput=e=>setScrollSpeed(e.target.value);
setScrollSpeed($("scrollSpeed").value);

async function keepAwake(){
  try{
    if("wakeLock"in navigator)wakeLock=await navigator.wakeLock.request("screen");
  }catch(e){}
}

async function releaseAwake(){
  try{await wakeLock?.release()}catch(e){}
  wakeLock=null;
}

$("stageBtn").onclick=async()=>{
  $("stageOverlay").hidden=false;
  render();
  await keepAwake();
  if(document.documentElement.requestFullscreen){
    try{await document.documentElement.requestFullscreen()}catch(e){}
  }
};

$("exitStage").onclick=async()=>{
  $("stageOverlay").hidden=true;stopMetronome();
  stopScroll();
  await releaseAwake();
  if(document.fullscreenElement){
    try{await document.exitFullscreen()}catch(e){}
  }
};

document.addEventListener("visibilitychange",()=>{
  if(document.visibilityState==="visible"&&!$("stageOverlay").hidden)keepAwake();
});


/* Per-song metronome: manually started; Web Audio uses look-ahead scheduling. */
let metronomeTimer=null,metronomeVisualTimer=null,metronomeAudioContext=null,metronomeNextTime=0,metronomeBeatIndex=0,metronomeRunning=false;
function updateMetronomeCompactStop(){const button=$("metronomeCompactStop");if(button)button.hidden=!(metronomeRunning&&!$("metronomePanel").open)}
function metronomeSettings(x=song()){return {bpm:Math.max(40,Math.min(240,Number(x?.metronome?.bpm)||120)),meter:Math.max(2,Math.min(7,Number(x?.metronome?.meter)||4)),audio:x?.metronome?.audio!==false,visual:x?.metronome?.visual!==false}}
function updateMetronomeControls(x=song()){const m=metronomeSettings(x);$("metronomeBpm").value=m.bpm;$("metronomeMeter").value=m.meter;$("metronomeAudio").checked=m.audio;$("metronomeVisual").checked=m.visual;$("metronomeBpmDisplay").textContent=m.bpm;$("metronomeSummary").textContent=m.bpm+" BPM · "+m.meter+"/4";$("metronomeBeat").textContent="1";$("metronomeBeat").classList.remove("first-beat");$("metronomeBeat").setAttribute("aria-label","Beat 1 of "+m.meter);$("metronomeStart").textContent=metronomeRunning?"Stop metronome":"Start metronome"}
function saveMetronomeSettings(){const x=song();if(!x)return;x.metronome={bpm:Math.max(40,Math.min(240,Number($("metronomeBpm").value)||120)),meter:Number($("metronomeMeter").value)||4,audio:$("metronomeAudio").checked,visual:$("metronomeVisual").checked};updateMetronomeControls(x);save();if(metronomeRunning){stopMetronome();startMetronome()}}
["metronomeBpm","metronomeMeter","metronomeAudio","metronomeVisual"].forEach(id=>$(id).addEventListener("change",saveMetronomeSettings));
function flashMetronomeBeat(index){const flash=$("metronomeBeat");flash.textContent=String(index+1);flash.classList.toggle("first-beat",index===0);flash.setAttribute("aria-label","Beat "+(index+1));flash.classList.remove("active");void flash.offsetWidth;flash.classList.add("active");if(metronomeVisualTimer)clearTimeout(metronomeVisualTimer);metronomeVisualTimer=setTimeout(()=>flash.classList.remove("active"),150)}
function scheduleMetronome(){if(!metronomeRunning)return;const m=metronomeSettings(),interval=60/m.bpm;while(metronomeNextTime<metronomeAudioContext.currentTime+.12){const beat=metronomeBeatIndex%m.meter,when=metronomeNextTime;if(m.audio){const osc=metronomeAudioContext.createOscillator(),gain=metronomeAudioContext.createGain();osc.frequency.value=beat===0?1320:880;gain.gain.setValueAtTime(.0001,when);gain.gain.exponentialRampToValueAtTime(.18,when+.004);gain.gain.exponentialRampToValueAtTime(.0001,when+.055);osc.connect(gain);gain.connect(metronomeAudioContext.destination);osc.start(when);osc.stop(when+.06)}const delay=Math.max(0,(when-metronomeAudioContext.currentTime)*1000);setTimeout(()=>{if(metronomeRunning)flashMetronomeBeat(beat)},delay);metronomeNextTime+=interval;metronomeBeatIndex++}metronomeTimer=setTimeout(scheduleMetronome,25)}
async function startMetronome(){const x=song();if(!x)return;const m=metronomeSettings();if(!m.audio&&!m.visual){alert("Turn on sound or the visual beat first.");return}stopMetronome();try{if(m.audio){const C=window.AudioContext||window.webkitAudioContext;if(!C)throw new Error("Audio metronome is not supported in this browser.");if(!metronomeAudioContext||typeof metronomeAudioContext.createOscillator!=="function")metronomeAudioContext=new C();if(metronomeAudioContext.state==="suspended")await metronomeAudioContext.resume()}else{let origin=performance.now();metronomeAudioContext={get currentTime(){return (performance.now()-origin)/1000}}}metronomeRunning=true;metronomeBeatIndex=0;metronomeNextTime=metronomeAudioContext.currentTime+.04;$("metronomeStart").textContent="Stop metronome";updateMetronomeCompactStop();scheduleMetronome()}catch(e){stopMetronome();alert(e.message||"Could not start the metronome.")}}
function stopMetronome(){metronomeRunning=false;if(metronomeTimer)clearTimeout(metronomeTimer);metronomeTimer=null;if(metronomeVisualTimer)clearTimeout(metronomeVisualTimer);metronomeVisualTimer=null;$("metronomeBeat")?.classList.remove("active","first-beat");if($("metronomeStart"))$("metronomeStart").textContent="Start metronome";updateMetronomeCompactStop()}
$("metronomeStart").onclick=()=>metronomeRunning?stopMetronome():startMetronome();
$("metronomeCompactStop").onclick=stopMetronome;
$("metronomePanel").addEventListener("toggle",()=>{if(!$("metronomePanel").open){const auto=autoCollapsedMetronome;autoCollapsedMetronome=false;if(metronomeRunning&&!auto)stopMetronome();else updateMetronomeCompactStop()}else updateMetronomeCompactStop()});

let deferredPrompt=null;

window.addEventListener("beforeinstallprompt",e=>{
  e.preventDefault();
  deferredPrompt=e;
  $("installBtn").classList.remove("hidden");
});

$("installBtn").onclick=async()=>{
  if(!deferredPrompt)return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt=null;
  $("installBtn").classList.add("hidden");
};


async function blobToBase64(blob){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(",")[1]);r.onerror=()=>reject(r.error);r.readAsDataURL(blob)})}
async function downloadBackup(){try{const media=await mediaAll();const mediaBackup=await Promise.all(media.map(async x=>({id:x.id,type:x.type||x.blob.type,data:await blobToBase64(x.blob)})));const backup={format:"stage-lyrics-backup",version:2,exportedAt:new Date().toISOString(),data,media:mediaBackup};const blob=new Blob([JSON.stringify(backup)],{type:"application/json"});const url=URL.createObjectURL(blob);const link=document.createElement("a");link.href=url;link.download="stage-lyrics-backup-"+new Date().toISOString().slice(0,10)+".json";document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(e){alert("Could not create the backup. Please check that your browser has enough storage available.")}}

function validBackup(value){
  const d=value?.format==="stage-lyrics-backup"?value.data:value?.data||value;
  return !!d&&Array.isArray(d.setlists)&&d.setlists.every(s=>
    s&&typeof s.id==="string"&&typeof s.name==="string"&&Array.isArray(s.songs)&&s.songs.every(x=>
      x&&typeof x.id==="string"&&typeof x.title==="string"&&(typeof x.lyrics==="string"||Array.isArray(x.content))
    )
  )?d:null;
}

$("exportBackup").onclick=downloadBackup;
$("importBackup").onclick=()=>$("backupFile").click();
$("backupFile").onchange=async e=>{
  const file=e.target.files?.[0];
  if(!file)return;
  try{
    const parsed=JSON.parse(await file.text());
    const restored=validBackup(parsed);
    if(!restored)throw new Error("This file is not a valid Stage Lyrics backup.");
    if(!confirm("Restoring this backup will replace the songs and setlists currently stored on this device. Continue?"))return;
    if(Array.isArray(parsed.media)){for(const item of parsed.media){if(!item||typeof item.id!=="string"||typeof item.data!=="string")throw new Error("The backup contains an invalid image.");const raw=atob(item.data),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);await mediaPut(item.id,new Blob([bytes],{type:item.type||"image/jpeg"}))}}
    data=restored;
    stageFontScale=Number.isFinite(data.stageFontScale)?Math.min(1.2,Math.max(.65,data.stageFontScale)):.9;
    data.stageFontScale=stageFontScale;
    currentSet=null;
    currentSong=null;
    save();
    showHome();
    alert("Backup restored successfully.");
  }catch(err){
    alert(err.message==="This file is not a valid Stage Lyrics backup."?err.message:"Could not read this backup file.");
  }finally{
    e.target.value="";
  }
};

if("serviceWorker"in navigator){
  window.addEventListener("load",async()=>{
    const hadController=!!navigator.serviceWorker.controller;
    if(hadController){
      navigator.serviceWorker.addEventListener("controllerchange",()=>window.location.reload(),{once:true});
    }
    try{
      const registration=await navigator.serviceWorker.register("./sw.js",{updateViaCache:"none"});
      registration.update().catch(()=>{});
    }catch(e){}
  });
}

showHome();
