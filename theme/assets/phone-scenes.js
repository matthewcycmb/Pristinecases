// Coordinates refer to the original 1122 × 1402 photos. Only the phone inside
// the clear rim changes. The card, hands, scenery and framing stay registered.
window.pristineGallery = function (gallery, reveal) {
  'use strict';
  const scenes = {
    'in-hand': {
      rim: 'M229 1073 L292 180 Q298 105 369 96 L683 58 Q784 48 779 143 L729 1078 Q723 1161 646 1158 L304 1152 Q228 1155 229 1073Z',
      card: 'M233 1049 L265 478 Q268 418 323 415 L696 392 Q770 390 761 459 L728 1047 Q725 1100 683 1100 L274 1100 Q228 1100 233 1049Z',
      tray: 'M270 450 L291 177 Q300 106 367 95 L684 58 Q785 48 779 148 L765 438 Q753 385 694 392 L326 414 Q287 417 270 450Z',
      mount: [.975,-.099,-.064,.977,294,106],
      lenses: [[375,184,60],[365,314,60],[496,239,61]],
      flash: [697,146,26], sensor: [692,290,24], mic: [695,217,5]
    },
    collector: {
      rim: 'M196 1043 L369 236 Q389 139 488 156 L794 216 Q887 235 869 335 L718 1137 Q699 1237 603 1221 L282 1168 Q181 1151 196 1043Z',
      card: 'M260 1018 L366 518 Q370 496 393 501 L743 567 Q765 571 759 595 L671 1086 Q669 1103 648 1100 L277 1038 Q258 1035 260 1018Z',
      tray: 'M335 510 L391 251 Q407 166 486 183 L778 237 Q852 250 838 325 L786 558 Q778 522 743 515 L411 455 Q355 446 335 510Z',
      mount: [.88,.159,-.174,.873,405,186],
      lenses: [[476,256,54],[453,371,54],[576,330,55]],
      flash: [770,305,24], sensor: [748,425,22], mic: [759,364,5]
    },
    clear: {}
  };
  const textures = new Map();
  const entries = Object.entries(scenes).map(([name,scene]) => {
    const slide = gallery.querySelector('.photo-' + name);
    const img = slide.querySelector('img');
    return {name,scene,slide,img,caption:img.alt};
  });
  let selected, pending, version = 0;

  // Same families and Pro Max scaling as the front-on studio render.
  function camera(model) {
    const generation = Number(model.split(' ')[1]);
    const type = model.includes('Pro') ? (generation >= 17 ? 'wide' : 'triple') :
      (generation >= 16 ? 'vertical' : 'diagonal');
    // Slight variations in the size of the lens group across generations.
    const fit = {13:.95,14:.98,15:1,16:1,17:1,18:1.015};
    const scale = (model.endsWith(' Max') ? .91 : 1) * fit[generation];
    const size = {triple:276,diagonal:222,vertical:230,wide:278}[type] * scale;
    return {type, scale, size, width: type === 'vertical' ? size * .49 : size};
  }
  function texture(type) {
    if (!textures.has(type)) {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.src = gallery.dataset[type];
      textures.set(type,image);
    }
    return textures.get(type);
  }

  // Map the original lighting to the selected swatch. Preserve bright clear
  // edges, the wordmark, deep shadows and the black glass inside each lens.
  function tint(ctx, x, y, w, h, rgb, surface) {
    const pixels = ctx.getImageData(x,y,w,h);
    const a = pixels.data;
    const glass = surface === 'camera';
    const collector = surface === 'collector';
    const midpoint = glass ? 166 : 66;
    const ramp = rgb.map(channel => Uint8ClampedArray.from({length:256}, (_,n) => {
      const lit = channel * .94;
      return n < midpoint ? lit * Math.pow(n/midpoint, glass ? 1.14 : .72) :
        lit + (255-lit)*(n-midpoint)/(255-midpoint);
    }));
    for (let i=0; i<a.length; i+=4) {
      const red = a[i], green = a[i+1], blue = a[i+2];
      const berry = collector && red > green+8 && red > blue+6;
      const level = berry ? Math.round(.63*red+.37*green) : (red+2*green+blue)>>2;
      if (glass && (level<58 || blue>green+12 || level>215)) continue;
      if (collector && !berry && (y+Math.floor(i/(4*w))>499 || level>132)) continue;
      a[i]=ramp[0][level]; a[i+1]=ramp[1][level]; a[i+2]=ramp[2][level];
    }
    ctx.putImageData(pixels,x,y);
  }

  function glassDetail(ctx,img,[x,y,r],scale=1,dx=x,dy=y) {
    const radius = r * scale;
    ctx.save();
    ctx.beginPath();
    ctx.arc(dx,dy,radius,0,Math.PI*2);
    ctx.clip();
    ctx.drawImage(img,x-r,y-r,r*2,r*2,dx-radius,dy-radius,radius*2,radius*2);
    ctx.restore();
  }
  function paintPhone(ctx,entry,config,part) {
    const {img,name,scene} = entry;
    const {type,scale,size,width,rgb} = config;
    const mask = new Path2D(scene.rim+scene.card);
    const tray = new Path2D(scene.tray);
    ctx.save();
    ctx.clip(mask,'evenodd');
    // putImageData ignores clips, so composite the masked layer from a buffer.
    const buffer = document.createElement('canvas');
    buffer.width=img.naturalWidth;
    buffer.height=img.naturalHeight;
    const layer = buffer.getContext('2d',{willReadFrequently:true});
    layer.drawImage(img,0,0);
    tint(layer,190,48,690,1180,rgb,name);
    ctx.drawImage(buffer,0,0);
    ctx.clip(tray);
    if (type === 'wide' && scale === 1) {
      for (const lens of [...scene.lenses,scene.flash,scene.sensor,scene.mic]) glassDetail(ctx,img,lens);
    } else {
      // The original clear outer rim stays in place. Fit the new camera
      // assembly to each photo's perspective inside that rim.
      if (type === 'wide') {
        const plate = name === 'collector' ?
          'M392 355 L417 252 Q425 193 492 204 L769 252 Q833 262 821 326 L799 437 Q790 493 726 480 L439 425 Q378 415 392 355Z' :
          'M305 325 L317 181 Q321 130 375 122 L685 88 Q753 81 751 150 L745 295 Q741 343 687 357 L368 380 Q303 387 305 325Z';
        ctx.clip(new Path2D(plate));
      }
      const light=ctx.createLinearGradient(340,98,565,500);
      for (const [offset,level] of [[0,1.06],[.44,.96],[.6,.98],[1,.79]]) {
        light.addColorStop(offset,'rgb('+rgb.map(c=>Math.round(c*level)).join(',')+')');
      }
      ctx.fillStyle=light;
      ctx.fill(tray);
      if (type === 'wide') {
        const [ax,ay] = scene.lenses[0];
        for (const lens of scene.lenses) {
          const x=ax+(lens[0]-ax)*scale, y=ay+(lens[1]-ay)*scale;
          ctx.save();
          ctx.shadowColor='rgba(0,0,0,.55)'; ctx.shadowBlur=8; ctx.shadowOffsetY=6;
          ctx.beginPath(); ctx.arc(x,y,lens[2]*scale,0,2*Math.PI); ctx.fill();
          ctx.restore();
          glassDetail(ctx,img,lens,scale,x,y);
        }
        for (const dot of [scene.flash,scene.sensor,scene.mic]) glassDetail(ctx,img,dot,scale);
      } else {
        // The generated optics are cropped to the outside edge of their glass.
        const vertical=type==='vertical';
        const [sx,sy,sw,sh]=vertical?[170,16,289,605]:[17,17,606,606];
        buffer.width=part.naturalWidth; buffer.height=part.naturalHeight;
        layer.drawImage(part,0,0);
        tint(layer,0,0,buffer.width,buffer.height,rgb,'camera');
        ctx.transform(...scene.mount);
        const block = new Path2D();
        block.roundRect(16,15,width,size,vertical ? width/2 : size*.25);
        ctx.save();
        ctx.shadowColor='rgba(0,0,0,.45)'; ctx.shadowBlur=9; ctx.shadowOffsetY=6;
        ctx.strokeStyle='rgba(255,255,255,.8)'; ctx.lineWidth=6; ctx.stroke(block);
        ctx.restore();
        ctx.save();
        ctx.clip(block);
        ctx.drawImage(buffer,sx,sy,sw,sh,16,15,width,size);
        ctx.restore();
        if (vertical) glassDetail(ctx,img,scene.flash,.86,width+62,15+size*.5);
      }
    }
    ctx.restore();
    buffer.width=0;
  }

  function paintClear(ctx,img,{type,width,size}) {
    // Keep the empty shell clear. Only the aperture depends on the device.
    if (type === 'wide') return;
    const w = width*.89, h = size*.92;
    ctx.save();
    ctx.clip(new Path2D('M424 349 L429 126 Q441 49 507 50 L795 88 Q874 101 874 193 L874 407 L819 429 L490 415 Q448 409 424 366Z'));
    const light=ctx.createLinearGradient(425,0,875,0);
    light.addColorStop(0,'#fafafa'); light.addColorStop(1,'#f3f3f3');
    ctx.fillStyle=light;
    ctx.fillRect(420,47,458,385);
    ctx.translate(429,54); ctx.transform(1,.059,0,1,0,0);
    ctx.drawImage(img,424,46,449,377,0,0,w,h);
    ctx.restore();
  }
  function displayPhoto(img,canvas) {
    // Downsample once for low-density displays to keep fine foil and clear
    // plastic details smooth, including in the scaled iPhone preview.
    const ratio=Math.min(img.clientWidth/canvas.width,img.clientHeight/canvas.height)*devicePixelRatio;
    if (ratio>=.8 || ratio<=0) return canvas;
    const width=Math.ceil(canvas.width*ratio),height=Math.ceil(canvas.height*ratio);
    do {
      const output=document.createElement('canvas');
      output.width=Math.max(width,Math.floor(canvas.width/2));
      output.height=Math.max(height,Math.floor(canvas.height/2));
      const target=output.getContext('2d',{willReadFrequently:true});
      target.imageSmoothingQuality='high';
      target.drawImage(canvas,0,0,output.width,output.height);
      canvas.width=0;
      canvas=output;
    } while (canvas.width>width || canvas.height>height);
    return canvas;
  }
  function finishSlide(ready = true) {
    if (!pending) return;
    pending = null;
    reveal(ready);
  }
  async function refresh() {
    const request=++version;
    const entry=entries.find(e=>pending ? e.slide===pending : !e.slide.hidden);
    if (!entry || !selected) return finishSlide();
    const {name,slide,img}=entry;
    const config=selected;
    const key=name==='clear' ? config.model : config.model+' · '+config.finish;
    if (slide.dataset.rendered===key) {
      finishSlide();
      if (entry.height>=img.clientHeight) return;
    }
    const part=name!=='clear' && config.type!=='wide' ? texture(config.type) : null;
    slide.dataset.scene=name;
    try {
      await Promise.all([img.decode(),part?.decode()]);
      if (request!==version) return;
      const canvas=document.createElement('canvas');
      canvas.width=img.naturalWidth;
      canvas.height=img.naturalHeight;
      const ctx=canvas.getContext('2d');
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(img,0,0);
      if (name==='clear') paintClear(ctx,img,config);
      else paintPhone(ctx,entry,config,part);
      // Reveal and replace the canvas in the same frame. A hidden image has no display size.
      finishSlide();
      const result=displayPhoto(img,canvas);
      result.setAttribute('aria-hidden','true');
      const previous=slide.querySelector('canvas');
      if (previous) { previous.width=0; previous.remove(); }
      slide.append(result);
      entry.height=img.clientHeight;
      slide.dataset.rendered=key;
      img.alt=entry.caption+' for '+key;
    } catch (error) {
      if (request!==version) return;
      finishSlide(img.naturalWidth > 0);
      delete slide.dataset.scene;
      delete slide.dataset.rendered;
      slide.querySelector('canvas')?.remove();
      img.alt=entry.caption;
      if (part) textures.delete(config.type);
      console.warn('Unable to render the selected phone photo.',error);
    }
  }
  // CSS scales the existing canvas throughout a scroll. Only render a larger
  // copy after the gallery settles. Changing a model or a slide stays immediate.
  if ('ResizeObserver' in window) {
    let resizeTimer;
    new ResizeObserver(() => {
      clearTimeout(resizeTimer);
      const visible=entries.find(e=>!e.slide.hidden);
      if (visible && visible.height<visible.img.clientHeight) {
        resizeTimer=setTimeout(() => {
          if (!pending && gallery.isConnected && !visible.slide.hidden) refresh();
        },150);
      }
    }).observe(gallery);
  }
  function select(model,finish) {
    if (selected?.model===model && selected.finish===finish.name) return;
    const rgb=finish.hex.match(/[a-f\d]{2}/ig).map(v=>parseInt(v,16));
    selected={model,finish:finish.name,rgb,...camera(model)};
    refresh();
  }
  return {
    select,
    show(slide) {
      pending=slide;
      refresh();
    }
  };
};
