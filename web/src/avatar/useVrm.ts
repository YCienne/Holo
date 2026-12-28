import { useEffect, useState } from 'react'
import { VRMUtils } from '@pixiv/three-vrm'
import type { VRM } from '@pixiv/three-vrm'
import { loadVrm } from './loadVrm'

export type AvatarStatus = 'loading' | 'ready' | 'error'

export interface AvatarState {
  status: AvatarStatus
  vrm: VRM | null
  error: string | null
}

export function useVrm(url: string): AvatarState {
  const [status, setStatus] = useState<AvatarStatus>('loading')
  const [vrm, setVrm] = useState<VRM | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    let loaded: VRM | null = null

    const { promise, cancel } = loadVrm(url)
    promise
      .then((result) => {
        if (cancelled) {
          VRMUtils.deepDispose(result.scene)
          return
        }
        loaded = result
        setVrm(result)
        setStatus('ready')
      })
      .catch((loadError: unknown) => {
        if (cancelled) return
        setError(loadError instanceof Error ? loadError.message : 'Could not load avatar')
        setStatus('error')
      })

    return () => {
      cancelled = true
      cancel()
      if (loaded) {
        VRMUtils.deepDispose(loaded.scene)
      }
    }
  }, [url])

  return { status, vrm, error }
}
