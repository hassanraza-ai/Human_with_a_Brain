async function loadRig(file, full = false) {
  const T = THREE;
  const { scene: human } = await new T.GLTFLoader().loadAsync(file);
  const transforms = [];
  const bones = {};
  const cortex = [];
  human.updateMatrixWorld(true);
  human.traverse((object) => {
    if (object.isBone) {
      bones[object.name] = object;
      transforms.push({
        object,
        rest: object.quaternion.clone(),
        inverse: object.getWorldQuaternion(new T.Quaternion()).invert(),
      });
    }
    if (!object.isMesh) return;
    object.frustumCulled = false;
    const type = object.material.name;
    if (type === 'Cortex') {
      cortex.push(object);
      return;
    }
    if (type === 'Suit' || type === 'Ceramic') {
      const mat = new T.MeshPhongMaterial({
        color: 0x5687b7,
        specular: 0x457ca6,
        shininess: 30,
        transparent: true,
      });
      if (full) {
        mat.color.set(0x9dc0db);
        mat.onBeforeCompile = (shader) => {
          shader.vertexShader =
            'varying vec3 rest;\n' +
            shader.vertexShader.replace(
              '#include <begin_vertex>',
              '#include <begin_vertex>\nrest=position;',
            );
          shader.fragmentShader =
            'varying vec3 rest;\n' +
            shader.fragmentShader.replace(
              '#include <opaque_fragment>',
              `
            float edge=pow(1.-max(dot(normalize(vViewPosition),normal),0.),2.);
            float x=abs(rest.x), y=rest.y;
            float joint=min(abs(y+.32),abs(y-.37)+step(x,.24));
            float chest=abs(y-.445-.38*x)+step(.2,x);
            float armor=smoothstep(.028,.046,joint)*smoothstep(.06,.16,abs(y-.07))*smoothstep(-.755,-.72,y);
            armor=max(armor,smoothstep(.45,.48,x));
            if(y<.645) {
              outgoingLight*=mix(vec3(.032,.066,.14),vec3(.24,.46,.73),armor);
              outgoingLight*=.89+.11*smoothstep(.0,.22,fract(145.*y));
              float trim=min(min(abs(y-.628),abs(joint-.044)),min(chest,abs(y-.183)));
              outgoingLight+=vec3(.05,.7,.98)*(1.-smoothstep(.001,.004,trim));
            }
            outgoingLight+=edge*vec3(.06,.36,.54);
            diffuseColor.a=mix(1.,.11+.48*edge,smoothstep(.8,.832,y));
            #include <opaque_fragment>`,
            );
        };
      } else
        mat.onBeforeCompile = (shader) => {
          shader.vertexShader =
            'varying vec3 rest;\n' +
            shader.vertexShader.replace(
              '#include <begin_vertex>',
              '#include <begin_vertex>\nrest=position;',
            );
          shader.fragmentShader =
            'varying vec3 rest;\n' +
            shader.fragmentShader.replace(
              '#include <opaque_fragment>',
              `
        float edge=pow(1.0-max(0.0,dot(normalize(vViewPosition),normal)),2.3);
        float fabric=1.0-smoothstep(.632,.635,rest.y);
        fabric*=1.0-smoothstep(.205,.225,rest.z)*smoothstep(.435,.475,abs(rest.x));
        outgoingLight=mix(outgoingLight,outgoingLight*vec3(.115,.24,.46),fabric);
        outgoingLight+=vec3(.04,.48,1.)*edge;
        float collar=1.-smoothstep(.001,.002,abs(rest.y-.626));
        outgoingLight+=vec3(.04,.6,.78)*collar;

        float skull=smoothstep(.799,.84,rest.y);
        diffuseColor.a=mix(1.,.13+.62*edge,skull);
        if(fabric>.55){
          float stripe=fract(155.*rest.y);
          outgoingLight*=.88+.12*smoothstep(.0,.27,stripe);
          float seam=abs(rest.y-.472-.37*abs(rest.x));
          if(rest.z>.036 && abs(rest.x)<.19) outgoingLight+=vec3(.02,.45,.67)*(1.-smoothstep(.0004,.002,seam));
          diffuseColor.a*=smoothstep(.16,.245,rest.y);
        }
        #include <opaque_fragment>`,
            );
        };
      object.material = mat;
    } else if (type === 'Iris') object.material = new T.MeshBasicMaterial({ color: 0x39eaff });
  });
  const mouth = new T.Mesh(
    new T.SphereGeometry(1, 24, 12),
    new T.MeshBasicMaterial({ color: 0x061326 }),
  );
  mouth.position.set(0, 0.728, 0.128);
  mouth.scale.set(0.024, 0.019, 0.015);
  bones.head.attach(mouth);
  const axes = { x: new T.Vector3(1, 0, 0), y: new T.Vector3(0, 1, 0), z: new T.Vector3(0, 0, 1) };
  const byName = Object.fromEntries(transforms.map((t) => [t.object.name, t]));
  function rotate(name, axis, angle) {
    const { object, inverse } = byName[name];
    const direction = axes[axis].clone().applyQuaternion(inverse);
    object.quaternion.multiply(new T.Quaternion().setFromAxisAngle(direction, angle));
  }

  return { human, cortex, bones, transforms, rotate };
}

function wheelZoom(element, apply) {
  element.addEventListener(
    'wheel',
    (event) => {
      if (event.ctrlKey || event.metaKey || !event.deltaY) return;
      event.preventDefault();
      const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1;
      const pixels = Math.max(-250, Math.min(250, event.deltaY * units));
      apply(Math.exp(-pixels * 0.0016));
    },
    { passive: false },
  );
}
