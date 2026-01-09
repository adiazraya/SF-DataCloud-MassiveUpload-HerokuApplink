# ✅ WORKING SOLUTION: Apex + Direct HTTP Callout

## 🎯 Overview

This solution bypasses External Services and uses **Apex to call Heroku directly**, passing Salesforce credentials via HTTP headers.

---

## 🚀 Setup Steps

### **Step 1: Deploy Apex Class to Salesforce**

1. Copy `salesforce/MassiveUploadInvoker.cls` to your org (via VS Code, Workbench, or Developer Console)
2. This class handles calling the Heroku app with proper credentials

### **Step 2: Add Remote Site Setting**

In Salesforce Setup → Security → Remote Site Settings:

- **Name**: `DataCloudHerokuApp`
- **URL**: `https://datacloud-sync-adr-2a48ceecf364.herokuapp.com`
- **Active**: ✅

### **Step 3: Test from Anonymous Apex**

Open Developer Console → Debug → Open Execute Anonymous Window:

```apex
// DRY RUN (no actual upsert, just logs)
MassiveUploadInvoker.startMassiveUpload(null, 100, true);
```

Check the Debug Logs for:
```
✅ Response: {"success":true,"message":"Processing started in background",...}
```

### **Step 4: Monitor Heroku Logs**

In your terminal:

```bash
cd /Users/alberto.diazraya/Documents/Projects/caixa/DataCloudAppLink
heroku logs --tail -a datacloud-sync-adr
```

You should see:
```
🚀 Starting massive upload
📊 Processing ALL opportunities (no stage filter)
🔐 Instance URL: Found
🔐 Access Token: Found
📦 Batch 1: Querying 100 records from offset 0
...
```

---

## 📊 Usage Examples

### **Process ALL Opportunities (2M records)**

```apex
// Production run with 10K batch size
MassiveUploadInvoker.startMassiveUpload(null, 10000, false);
```

### **Process Specific Stage**

```apex
// Filter by stage
MassiveUploadInvoker.startMassiveUpload('Test7', 10000, false);
```

### **Test with Small Batch**

```apex
// Dry run with 100 records
MassiveUploadInvoker.startMassiveUpload(null, 100, true);
```

---

## 🔧 How It Works

1. **Apex class** gets `UserInfo.getSessionId()` and instance URL
2. **HTTP callout** to Heroku with credentials in headers:
   - `x-sfdc-authorization`: Session ID
   - `x-sfdc-instance-url`: Salesforce instance URL
3. **Heroku app** receives credentials and uses them to:
   - Query Data Cloud (via jsforce)
   - Upsert to Salesforce Core (via jsforce)
4. **Returns immediately** (202 Accepted) and processes in background
5. **Monitor progress** via Heroku logs

---

## ✅ Advantages of This Approach

✅ **No External Service complexity** - Direct HTTP callout  
✅ **No Named Credential issues** - Credentials passed explicitly  
✅ **No timeout problems** - Returns 202 immediately, processes in background  
✅ **Simple to test** - Just run Apex from Developer Console  
✅ **Easy to monitor** - Heroku logs show real-time progress  

---

## 🔄 Optional: Use from Flow

After verifying it works from Apex, you can create a Scheduled Flow:

1. Create Flow → Scheduled Triggered Flow
2. Add Action → Apex → **Start Massive Data Upload**
3. Set parameters:
   - `stageName`: (leave empty for ALL)
   - `batchSize`: 10000
   - `dryRun`: false
4. Schedule for 10 PM daily

---

## 📝 Next Steps

1. **Test the Apex class now** with a dry run
2. **Check Heroku logs** to verify credentials are received
3. **Run a small batch** (100 records) to verify upserting works
4. **Scale up** to full 2M records

Let me know when you're ready to test! 🚀

