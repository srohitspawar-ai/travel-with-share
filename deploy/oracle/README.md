# Run Travel With Share on an Oracle free server

One server runs the website and the backend. The database stays on MongoDB Atlas, so nothing is lost if the server is.

```mermaid
flowchart LR
  phone["Phones and browsers"] -->|"HTTPS 443"| caddy
  subgraph oracle["Oracle Always Free server: Ampere A1, 2 CPUs, 12 GB, Ubuntu 24.04"]
    caddy["Caddy: HTTPS and website files"] -->|"/api"| api["Backend: FastAPI, 2 workers"]
  end
  api --> mongo[("MongoDB Atlas")]
  api --> clerk["Clerk sign-in"]
  api --> maps["Maps and routes"]
```

## Before you start
- MongoDB Atlas address (`mongodb+srv://...`)
- Clerk **publishable** and **secret** keys
- Geoapify keys, if you use them

Your keys are typed on the server only. Never put them in GitHub or in a chat.

## 1. Create the server
1. In Oracle Cloud, open **Compute > Instances > Create instance**.
2. Image: **Ubuntu 24.04** (the normal one, not Minimal).
3. Shape: **Ampere > VM.Standard.A1.Flex**, **2 OCPUs**, **12 GB**. It must say **Always Free-eligible**.
4. Network: create a new network with a **public subnet**, and assign a **public IPv4 address**.
5. **Save the private key** file. You cannot download it again.
6. Create it, and note the **public IP address**.

"Out of host capacity" means no free server is available now. Try another availability domain, or try later.

## 2. Open the web ports
Instance > its **subnet** > **Security list** > **Add ingress rules**. Add two rules:

| Source CIDR | Protocol | Destination port |
|---|---|---|
| 0.0.0.0/0 | TCP | 80 |
| 0.0.0.0/0 | TCP | 443 |

## 3. Let the server reach the database
In MongoDB Atlas > **Network Access**, add the server's public IP address.

## 4. Install
On your computer (Windows: PowerShell), connect to the server:

```
ssh -i path-to-your-key.key ubuntu@YOUR_SERVER_IP
```

Then run:

```
curl -fsSLO https://raw.githubusercontent.com/srohitspawar-ai/travel-with-share/development/deploy/oracle/setup.sh
sudo bash setup.sh
```

It asks a few questions. Press **Enter** at "Domain" to get a free test address with HTTPS, such as `https://1-2-3-4.sslip.io`.
Keep the test database name until you go live, so tests do not touch real users.

## Everyday commands

| What | Command |
|---|---|
| Put the newest code live | `sudo tws-update` |
| Use another branch | `sudo tws-update main` |
| Change the domain or a key | `sudo bash setup.sh` |
| See backend messages | `sudo journalctl -u travel-with-share -n 50` |
| Restart the backend | `sudo systemctl restart travel-with-share` |

An update that does not start is undone by itself, and the old version keeps running.

## Using your own domain
1. Where you bought the domain, add an **A record** pointing to the server's public IP address.
2. Run `sudo bash setup.sh` again and type the domain.
3. Clerk **Production** keys (`pk_live_`) work only with your own domain. Use the test keys with the free test address.

## Good to know
- **Oracle may take back idle servers.** It counts a server as idle when, over 7 days, CPU, network and memory use are all under 20%. A new app can be that quiet. If it happens, create a new server and repeat these steps; the data is safe in Atlas.
- **Keep Render and Vercel running** until this server has worked well for a while.
- Ubuntu security updates install by themselves. Restart the server sometimes with `sudo reboot`.
- Extra settings from `configuration/backend.env.example` can be added to `/etc/travel-with-share.env`. Then restart the backend.
