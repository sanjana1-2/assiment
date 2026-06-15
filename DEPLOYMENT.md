# Assicom Deployment Guide

Since Assicom relies on a local **SQLite database** (`database.sqlite`) to store its data, deploying it requires a server with a **persistent file system** so your database isn't wiped out when the server restarts or redeploys. 

> [!WARNING]
> Do NOT deploy this app to ephemeral serverless platforms like Vercel, Netlify, or Heroku's free tier. Their file systems are ephemeral, meaning your SQLite database will be erased every time the server sleeps or redeploys.

## Recommended Hosting Options

You have two main options for hosting:
1. **Virtual Private Server (VPS)**: Providers like DigitalOcean, AWS EC2, or Linode. Gives you full control over the machine.
2. **Render (with Persistent Disk)**: A managed platform where you can attach a persistent volume to store your database.

---

## 1. Preparing the Application for Production

I have already updated `server/index.js` to serve the React frontend dynamically. When running in production, the NodeJS server will handle both the API and serving the React app!

All you have to do is build the client. The deployment environment will run:
```bash
# Install dependencies
cd client && npm install
cd ../server && npm install

# Build the client app
cd ../client && npm run build
```

---

## 2. Deploying to a VPS (Ubuntu) - Step-by-Step

This is the most common and robust way to deploy a NodeJS/SQLite app.

### Step 1: Provision your Server
1. Create a Ubuntu 22.04 or 24.04 server on DigitalOcean, AWS, or Linode.
2. SSH into your server:
   ```bash
   ssh root@your_server_ip
   ```

### Step 2: Install Node.js & Git
Run the following commands on your server to install NVM, Node.js, and Git:
```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.7/install.sh | bash
source ~/.bashrc
nvm install 20
sudo apt update && sudo apt install git -y
```

### Step 3: Clone Your Code
If your code is on GitHub, clone it:
```bash
git clone https://github.com/your-username/assicom.git
cd assicom
```
*(Alternatively, you can securely copy your files to the server using `scp` or `rsync`.)*

### Step 4: Install Dependencies & Build
```bash
# Build client
cd client
npm install
npm run build

# Setup Server
cd ../server
npm install
```

### Step 5: Configure Environment Variables
Inside the `server` directory, create your `.env` file:
```bash
nano .env
```
Paste your production values. For example:
```env
PORT=5001
JWT_SECRET=super_secure_production_secret_key_123!
```
*(Press `Ctrl+O`, `Enter`, then `Ctrl+X` to save and exit).*

### Step 6: Start with PM2
We use PM2 to keep the NodeJS server running forever in the background.
```bash
npm install -g pm2
pm2 start index.js --name "assicom-server"
pm2 save
pm2 startup
```

Your app is now running! You can visit `http://your_server_ip:5001` in your browser.

> [!TIP]
> For a true production environment, it is highly recommended to install **Nginx** and set up a reverse proxy to forward traffic from port 80 to port 5001, allowing you to attach a free SSL certificate via **Certbot (Let's Encrypt)**.

---

## 3. Deploying to Render - Step-by-Step

Render makes it easier to deploy without managing the server yourself.

### Step 1: Create a Web Service
1. Go to [Render](https://render.com/) and create a new **Web Service**.
2. Connect your GitHub repository containing the Assicom app.

### Step 2: Configure the Service
- **Environment**: Node
- **Build Command**:
  ```bash
  cd client && npm install && npm run build && cd ../server && npm install
  ```
- **Start Command**:
  ```bash
  cd server && node index.js
  ```

### Step 3: Add Environment Variables
Add your variables like `JWT_SECRET` in the Render dashboard's Environment section. You do not need to add `PORT`, Render handles it automatically.

### Step 4: Attach a Persistent Disk (CRITICAL)
1. Go to the **Advanced** section.
2. Click **Add Disk**.
3. Name it `sqlite-data` and set the **Mount Path** to `/opt/render/project/src/server/data`.
4. Render will now store files saved to `server/data` permanently.

### Step 5: Deploy
Click **Create Web Service**. Render will install dependencies, build the React app, and start your Node.js server!
