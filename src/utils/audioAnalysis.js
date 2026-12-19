// Lightweight browser-side pitch/onset estimator.
// This is a preview aid, NOT a professional polyphonic audio-to-MIDI transcription engine.
export function analyzeAudioBuffer(buffer) {
  const channel = buffer.getChannelData(0);
  const sampleRate = buffer.sampleRate;
  const frameSize = 4096;
  const hop = 2048;
  const events = [];
  const minHz = 55, maxHz = 1400;
  let previousPitch = -1, previousStart = 0, previousEnergy = 0;
  for (let offset=0; offset+frameSize<channel.length; offset+=hop) {
    let energy=0;
    for(let i=0;i<frameSize;i++){const v=channel[offset+i];energy+=v*v;}
    energy=Math.sqrt(energy/frameSize);
    if(energy<0.008){previousPitch=-1;continue;}
    // Autocorrelation pitch estimate, suitable mainly for isolated/monophonic notes.
    let bestLag=-1,bestCorr=0;
    const minLag=Math.floor(sampleRate/maxHz),maxLag=Math.floor(sampleRate/minHz);
    for(let lag=minLag;lag<=maxLag;lag+=2){
      let corr=0;
      for(let i=0;i<frameSize-lag;i+=4)corr+=channel[offset+i]*channel[offset+i+lag];
      if(corr>bestCorr){bestCorr=corr;bestLag=lag;}
    }
    if(bestLag<0)continue;
    const hz=sampleRate/bestLag;
    if(hz<minHz||hz>maxHz)continue;
    const pitch=Math.max(21,Math.min(108,Math.round(69+12*Math.log2(hz/440))));
    const start=offset/sampleRate;
    if(pitch!==previousPitch || start-previousStart>0.22){
      events.push({pitch,start,duration:Math.max(.12,hop/sampleRate*1.5),velocity:Math.min(1,energy*12)});
      previousPitch=pitch;previousStart=start;
    }else if(events.length){events[events.length-1].duration=start-events[events.length-1].start+.08;}
    previousEnergy=energy;
  }
  return events;
}
