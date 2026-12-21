import type { VRMExpressionPresetName } from '@pixiv/three-vrm'

// Maps MediaPipe's 52 ARKit-style blendshapes onto VRM's expression presets.
// There is no official 1:1 correspondence between the two sets -- VRM's
// viseme presets (aa/ih/ou/ee/oh) are phoneme shapes, not individual
// blendshapes -- so this is a reasonable, documented approximation rather
// than a precise mapping:
//  - aa/ih/ou/ee/oh approximate mouth shape from the nearest blendshapes.
//  - blink/blinkLeft/blinkRight map directly from the matching eye blinks.
//  - happy/sad/angry/surprised approximate from brow and mouth shape.
//  - look{Up,Down,Left,Right} combine both eyes' look-direction blendshapes.
// `*Left`/`*Right` blendshape names refer to the subject's own left/right
// (not mirrored), per MediaPipe's documentation.
export function blendshapesToExpressions(
  face: Record<string, number>,
): Partial<Record<VRMExpressionPresetName, number>> {
  const value = (name: string) => face[name] ?? 0
  const average = (...names: string[]) => names.reduce((sum, name) => sum + value(name), 0) / names.length

  return {
    blink: average('eyeBlinkLeft', 'eyeBlinkRight'),
    blinkLeft: value('eyeBlinkLeft'),
    blinkRight: value('eyeBlinkRight'),
    aa: value('jawOpen'),
    ih: average('mouthStretchLeft', 'mouthStretchRight'),
    ou: value('mouthPucker'),
    ee: average('mouthSmileLeft', 'mouthSmileRight'),
    oh: value('mouthFunnel'),
    happy: average('mouthSmileLeft', 'mouthSmileRight'),
    angry: average('browDownLeft', 'browDownRight'),
    sad: average('mouthFrownLeft', 'mouthFrownRight'),
    surprised: value('browInnerUp'),
    lookUp: average('eyeLookUpLeft', 'eyeLookUpRight'),
    lookDown: average('eyeLookDownLeft', 'eyeLookDownRight'),
    lookLeft: average('eyeLookOutLeft', 'eyeLookInRight'),
    lookRight: average('eyeLookInLeft', 'eyeLookOutRight'),
  }
}
