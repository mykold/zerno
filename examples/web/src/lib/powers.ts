/** Every power includes the ones before it */
export const POWERS = [
  {
    value: "relay",
    level: 0,
    about: "Keeps and forwards the channel without reading it",
  },
  { value: "read", level: 1, about: "Relay, plus reads messages" },
  { value: "edit", level: 2, about: "Read, plus sends messages" },
  { value: "admin", level: 3, about: "Edit, plus gives and takes away powers" },
]
