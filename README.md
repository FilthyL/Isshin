# Psychology

## Why minds get stuck

`stuck/` is an interactive simulation of depression as a **symptom network**: 14 DSM symptoms that switch each other on, so that past a tipping point the pattern holds itself in place.

Open `stuck/index.html` through any static server (for example `cd stuck && python3 -m http.server`) and you can:

- **Watch one person live.** Their symptom network runs day by day above a 3D terrain of their mind's *exact* landscape, one ridge per stress level. Give them a bad month and watch the ball roll into the stuck valley and stay there.
- **Run the same bad month on 1,200 people.** Nearly everyone gets ill while the stress lasts. Only tightly linked networks stay ill a year later.
- **See hysteresis.** The way in is not the way out: people fall in at stress ≈ +1.0 but only climb out once stress drops to ≈ −0.6.
- **Test early-warning signals.** Critical slowing down appears just as often in people with no tipping point ahead. They are knocked over a ridge that is still standing, so the fall gives little warning.
- **Run a treatment trial.** The most connected symptom is not the best target, and loosening the whole network beats chasing single symptoms.

### How it works

- `stuck/model.js` holds the model, with no dependencies. The links are symmetric, so this is an Ising-type network. Its long-run distribution over all 2^14 symptom patterns is computed exactly by a Gray-code walk, which gives the landscape U(n) = −log P(n symptoms on). Stress tilts that landscape linearly. Daily dynamics are Glauber updates on a sparse (CSR) graph.
- Crowd simulations run in a pool of Web Workers built from the same source with `Function.prototype.toString`, so the page needs no build step. If workers are unavailable, the same code runs on the main thread. Treatment trials use common random numbers: every row uses the same people and the same luck, and each person is settled once and then replayed for every treatment.
- The page has no libraries. On weak hardware it drops to 1x pixels, 30 fps and no glow, and it skips frames where nothing visible changed. It pauses when scrolled away.

### Tests

```sh
node --test 'stuck/test/*.test.js'
```

The tests check the fast landscape against brute-force enumeration and check that long simulations match the exact landscape (detailed balance). They also cover RNG replay, the treatment-trial maths, hysteresis and the early-warning windows.

### Caveats

The link weights are illustrative, not estimated from data. This is a thinking tool, not a diagnostic test or a treatment guide. The model is built on Cramer et al. (2016), Borsboom (2017), Scheffer et al. (2009), van de Leemput et al. (2014), Wichers et al. (2016), Dablander et al. (2023) and Ditlevsen & Johnsen (2010).
