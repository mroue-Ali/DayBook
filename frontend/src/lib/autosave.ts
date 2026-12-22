export type Page = { text: string; version: number }

export type SaveState = 'saved' | 'waiting' | 'saving' | 'failed' | 'conflict'

/** The page was changed somewhere else since this copy was loaded. */
export class Conflict extends Error {}

const PAUSE = 1000
const RETRY = 5000

/**
 * Saves a text while it is being written: one request at a time, each on top of the version
 * before it. It lives outside React, so leaving the page doesn't lose what isn't saved yet.
 */
export class Autosave {
  text: string
  state: SaveState = 'saved'
  private saved: Page
  private send: (text: string, version: number) => Promise<number>
  private timer?: ReturnType<typeof setTimeout>
  private listeners = new Set<() => void>()

  constructor(page: Page, send: (text: string, version: number) => Promise<number>) {
    this.text = page.text
    this.saved = page
    this.send = send
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  /** A new value whenever something shown changes. */
  snapshot = () => `${this.state}:${this.text}`

  change(text: string) {
    this.text = text
    if (this.state !== 'conflict' && this.state !== 'saving') this.wait('waiting', PAUSE)
    this.tell()
  }

  /** Save now, if there is anything to save. */
  flush() {
    if (this.state === 'saving' || this.state === 'conflict') return
    clearTimeout(this.timer)
    if (this.text === this.saved.text) return this.become('saved')
    void this.save()
  }

  /** The server's page was loaded again. */
  receive(page: Page) {
    if (this.state !== 'saved' || page.version <= this.saved.version) return
    this.take(page)
  }

  keepMine(theirs: Page) {
    this.saved = theirs
    this.state = 'waiting'
    this.flush()
  }

  take(theirs: Page) {
    clearTimeout(this.timer)
    this.saved = theirs
    this.text = theirs.text
    this.become('saved')
  }

  private async save() {
    const text = this.text
    this.become('saving')
    try {
      this.saved = { text, version: await this.send(text, this.saved.version) }
    } catch (error) {
      if (error instanceof Conflict) return this.become('conflict')
      this.wait('failed', RETRY)
      return this.tell()
    }
    if (this.text === text) return this.become('saved')
    this.wait('waiting', PAUSE)
    this.tell()
  }

  private wait(state: SaveState, ms: number) {
    this.state = state
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.flush(), ms)
  }

  private become(state: SaveState) {
    this.state = state
    this.tell()
  }

  private tell() {
    this.listeners.forEach((listener) => listener())
  }
}
