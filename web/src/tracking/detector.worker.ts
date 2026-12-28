import { createCommandHandler } from './createCommandHandler'
import type { DetectorCommand } from './detectorMessages'

const handleCommand = createCommandHandler((event) => {
  self.postMessage(event)
})

self.onmessage = (event: MessageEvent<DetectorCommand>) => {
  void handleCommand(event.data)
}
