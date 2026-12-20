import type { CanvasCommand } from './types'

const LIMIT = 200

/** Pilha de desfazer/refazer. Cada comando tem um inverso exato. */
export class CanvasHistory {
  private undoStack: CanvasCommand[] = []
  private redoStack: CanvasCommand[] = []

  push(command: CanvasCommand): void {
    this.undoStack.push(command)
    if (this.undoStack.length > LIMIT) this.undoStack.shift()
    this.redoStack = []
  }

  /** Retorna o comando a aplicar para desfazer (o inverso do último). */
  undo(): CanvasCommand | null {
    const cmd = this.undoStack.pop()
    if (!cmd) return null
    this.redoStack.push(cmd)
    return invert(cmd)
  }

  /** Retorna o comando a reaplicar. */
  redo(): CanvasCommand | null {
    const cmd = this.redoStack.pop()
    if (!cmd) return null
    this.undoStack.push(cmd)
    return cmd
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0
  }

  clear(): void {
    this.undoStack = []
    this.redoStack = []
  }
}

export function invert(cmd: CanvasCommand): CanvasCommand {
  switch (cmd.type) {
    case 'add':
      return { type: 'remove', strokes: cmd.strokes }
    case 'remove':
      return { type: 'add', strokes: cmd.strokes }
    case 'move':
      return { ...cmd, dx: -cmd.dx, dy: -cmd.dy }
  }
}
