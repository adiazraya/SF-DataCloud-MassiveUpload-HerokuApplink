# DataCloud AppLink Sync

Heroku AppLink application for syncing millions of records from Salesforce Data Cloud to Salesforce Core.

## 🎯 Purpose

This application uses Heroku AppLink to efficiently process large volumes of data (2M+ records) from Data Cloud to Salesforce Core, avoiding Bulk API quota limitations.

## 🏗️ Architecture

```
Salesforce Apex/Flow → Heroku AppLink → Heroku App (Node.js)
                                           ↓
                    Query Data Cloud → Process in batches
                                           ↓
                    AppLink SDK → Upsert to Salesforce Core
```

## ✨ Benefits

- **No Bulk API quota issues**: Uses AppLink SDK instead of Bulk API jobs
- **Faster processing**: Leverages Heroku compute power
- **Simpler code**: No complex batch chaining
- **Better monitoring**: Heroku logs and metrics
- **Production-safe**: Won't exhaust API limits

## 📋 Prerequisites

- Heroku account with CLI installed
- Salesforce org with API access
- Node.js 18+ or Python 3.9+
- Heroku AppLink CLI plugin

## 🚀 Quick Start

### 1. Install Heroku AppLink Plugin

```bash
heroku plugins:install @heroku-cli/plugin-applink
```

### 2. Create Heroku App

```bash
heroku create datacloud-applink-sync
```

### 3. Provision AppLink Add-on

```bash
heroku addons:create applink -a datacloud-applink-sync
```

### 4. Connect to Salesforce

```bash
heroku applink:connection:create \
  --addon applink-xxxxx \
  --org production
```

### 5. Deploy Application

```bash
git push heroku main
```

### 6. Publish to Salesforce

```bash
heroku applink:publish \
  --addon applink-xxxxx \
  --connection conn-xxxxx \
  --openapi openapi.yaml
```

## 📁 Project Structure

```
DataCloudAppLink/
├── README.md                  # This file
├── package.json               # Node.js dependencies (or requirements.txt for Python)
├── server.js                  # Main application (or app.py for Python)
├── openapi.yaml               # API specification for Salesforce
├── Procfile                   # Heroku process definition
├── .gitignore                 # Git ignore rules
└── salesforce/                # Salesforce Apex code for invoking
    └── MassiveUploadInvoker.cls
```

## 🔧 Configuration

### Environment Variables

Set these in Heroku:

```bash
heroku config:set NODE_ENV=production -a datacloud-applink-sync
```

### User Mode

Configure in `openapi.yaml`:
- `user`: Current user's permissions
- `user-plus`: Enhanced permissions
- `authorized-user`: Service account

## 📊 Monitoring

### View Logs
```bash
heroku logs --tail -a datacloud-applink-sync
```

### Check Metrics
```bash
heroku metrics -a datacloud-applink-sync
```

## 🛠️ Development

### Local Setup

```bash
npm install  # or pip install -r requirements.txt
npm start    # or python app.py
```

### Testing

```bash
npm test
```

## 📚 Documentation

- [Heroku AppLink Documentation](https://devcenter.heroku.com/articles/heroku-applink)
- [Node.js SDK](https://github.com/heroku/heroku-applink-nodejs)
- [Python SDK](https://github.com/heroku/heroku-applink-python)

## 🤝 Contributing

This is an internal project. Contact the team for contribution guidelines.

## 📝 License

Internal use only.

---

**Created**: January 2026  
**Status**: In Development  
**Team**: Data Integration
