import { engine, Schemas } from '@dcl/sdk/ecs'

export const PartySnap = Schemas.Map({
  id: Schemas.String,
  leader: Schemas.String,
  level: Schemas.Int,
  diff: Schemas.Int,
  /** open (in the hub), running, done. */
  state: Schemas.String,
  members: Schemas.Array(Schemas.String),
  ready: Schemas.Array(Schemas.String),
  /** Run bookkeeping: seconds since the start, enemies slain / total, and the verdict once done. */
  time: Schemas.Number,
  slain: Schemas.Int,
  total: Schemas.Int,
  won: Schemas.Boolean,
  /** Counts up with every run the party starts, so a client can tell a new run in the same party. */
  run: Schemas.Int,
  /** While `done`: seconds left before the host sends the party back to the hall on its own.
   *  While `open`: seconds until the doors close and the run starts on its own (0: held open). */
  wait: Schemas.Number,
  /** The Rising only: the crowd its waves were sized for, so every client builds the same enemies. */
  crowd: Schemas.Int,
  /** The Rising only: cinematic or skip, chosen by the developer who launched it. */
  intro: Schemas.String,
  /** The Rising only: the chapter whose master is up (0 elsewhere). */
  chapter: Schemas.Int
})

/**
 * Every party in the room, as one synced component on one entity the host
 * owns. State, not a message: the SDK hands it to a joiner in the initial
 * state dump and to everyone else as a component update, so nobody has to
 * have been listening when it changed, and a host that comes back writes a
 * fresh one that every client simply reads.
 */
export const Parties = engine.defineComponent('dg::Parties', {
  /** Bumped on every write, so a reader can tell a fresh snapshot and restart its clock from it. */
  rev: Schemas.Int,
  list: Schemas.Array(PartySnap)
})
