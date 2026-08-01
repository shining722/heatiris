# Attribution — SNAP egonets-Facebook (facebook_combined)

| Field | Value |
| --- | --- |
| Dataset | **Social circles: Facebook** (`facebook_combined`) |
| Source | Stanford Network Analysis Project (SNAP) |
| URL | https://snap.stanford.edu/data/ego-Facebook.html |
| Edge list (gz) | https://snap.stanford.edu/data/facebook_combined.txt.gz |
| Authors / collect | J. McAuley, J. Leskovec (see SNAP page) |
| Paper | McAuley & Leskovec, *Learning to Discover Social Circles in Ego Networks*, NIPS 2012 |

## License / use note

SNAP datasets are provided for **research and academic** use. Redistribution of the trimmed sample in this repo is for HeatIris local demos only. Cite SNAP / Stanford and the paper above when publishing results. Do not treat this as a commercial redistribution license — check the SNAP site for current terms.

## Local files

- `facebook_combined.2k.txt` — first ~2000 undirected `u v` edges from `facebook_combined.txt`
- `facebook.2k.ndjson` — HeatIris L2 `social.edge` events (no message bodies)
- Regenerate: `node scripts/fetch-social-sample.mjs`

## Also available: SNAP ego-Twitter

| Field | Value |
| --- | --- |
| Dataset | Social circles: Twitter (`twitter_combined`) |
| URL | https://snap.stanford.edu/data/ego-Twitter.html |
| Edge list (gz) | https://snap.stanford.edu/data/twitter_combined.txt.gz |
| Notes | Directed follows; ~81k nodes / ~1.7M edges full. Prefer a 2k trim for local demos (same pipeline as Facebook). |
| Generate | `node scripts/fetch-social-sample.mjs --dataset twitter` (when supported) or gunzip + head -2000 |

Twitter often feels more "social product" for demos (follow graph). Facebook ego remains the default small undirected sample in-repo.
