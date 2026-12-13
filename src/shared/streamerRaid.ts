// A distinct chapter code keeps client/server wave layouts identical without changing scheduled Rising chapters.
export const STREAMER_RAID_CHAPTER = -1
export const STREAMER_RAID_DAMAGE = 0.12
export const streamerRaidBossHealth = (players: number) => 2500 + Math.max(1, players) * 1100
