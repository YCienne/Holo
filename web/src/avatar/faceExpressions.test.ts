import { describe, expect, it } from 'vitest'
import { blendshapesToExpressions } from './faceExpressions'

describe('blendshapesToExpressions', () => {
  it('defaults everything to 0 when no blendshapes are present', () => {
    const result = blendshapesToExpressions({})
    expect(result.blink).toBe(0)
    expect(result.aa).toBe(0)
    expect(result.happy).toBe(0)
  })

  it('maps jawOpen to the aa viseme', () => {
    const result = blendshapesToExpressions({ jawOpen: 0.8 })
    expect(result.aa).toBe(0.8)
  })

  it('averages both eyes for the combined blink preset but keeps per-eye presets separate', () => {
    const result = blendshapesToExpressions({ eyeBlinkLeft: 1, eyeBlinkRight: 0.5 })
    expect(result.blink).toBe(0.75)
    expect(result.blinkLeft).toBe(1)
    expect(result.blinkRight).toBe(0.5)
  })

  it('maps mouth smile blendshapes to both ee and happy', () => {
    const result = blendshapesToExpressions({ mouthSmileLeft: 0.6, mouthSmileRight: 0.4 })
    expect(result.ee).toBe(0.5)
    expect(result.happy).toBe(0.5)
  })

  it('combines both eyes look-direction blendshapes for lookLeft', () => {
    const result = blendshapesToExpressions({ eyeLookOutLeft: 0.2, eyeLookInRight: 0.6 })
    expect(result.lookLeft).toBe(0.4)
  })
})
