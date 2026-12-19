---
triggers:
    soft:
        condition: g.test == true OR (g.test1 <= 1 AND g.test2)
        weight: 1
actions:
    "OK":
        operations:
            - g.test = false
---

Potentially multiline, markdown description of your event
