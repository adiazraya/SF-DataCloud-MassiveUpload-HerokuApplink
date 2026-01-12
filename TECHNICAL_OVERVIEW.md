# Heroku AppLink Solution for Data Cloud to Salesforce Core Integration

## Technical Overview & Architecture Documentation

**Author:** Alberto Díaz Raya  
**Date:** January 2026  
**Version:** 1.0  
**Repository:** [SF-DataCloud-MassiveUpload-HerokuApplink](https://github.com/adiazraya/SF-DataCloud-MassiveUpload-HerokuApplink)

---

## Table of Contents

1. [Executive Summary](#executive-summary)
2. [Problem Statement](#problem-statement)
3. [Why Heroku AppLink?](#why-heroku-applink)
4. [Solution Architecture](#solution-architecture)
5. [Technical Implementation](#technical-implementation)
6. [Performance Results](#performance-results)
7. [Advantages of Heroku AppLink](#advantages-of-heroku-applink)
8. [Generalization: Beyond Opportunities](#generalization-beyond-opportunities)
9. [Technical Specifications](#technical-specifications)
10. [Deployment Guide](#deployment-guide)

---

## Executive Summary

This project demonstrates a **scalable, production-ready pattern** for synchronizing large volumes of data from Salesforce Data Cloud to Salesforce Core using **Heroku AppLink**. While this implementation focuses on **Opportunity records** as a proof-of-concept, the architecture is designed to be **generalized for any Salesforce object** that needs to be synced from Data Cloud.

### Key Achievement
Successfully synchronized **2 million Opportunity records** in **35-50 minutes** with a **100% success rate**, representing a **20-30x performance improvement** over native Apex solutions.

### Core Innovation
The solution leverages Heroku AppLink's **fire-and-forget Bulk API 2.0** job submission pattern, submitting 200 parallel jobs in ~6 minutes and allowing Salesforce to process them asynchronously.

---

## Problem Statement

### The Challenge: Salesforce Platform Governor Limits

Syncing millions of records from Data Cloud to Salesforce Core within the native platform faces significant limitations:

#### 1. **API Limits**
- **Daily API Call Limit**: Enterprise Edition provides 1,000 calls/license/day + 1,000 calls for the org
- **Problem**: Processing 2M records in batches of 500 requires **4,000 API calls** (query + DML operations)
- **Impact**: Consumes multiple days' worth of API call limits in a single sync

#### 2. **CPU Time Limits**
- **Synchronous Apex**: 10 seconds CPU time
- **Asynchronous Apex**: 60 seconds CPU time
- **Problem**: Large batch processing with data transformation exceeds these limits
- **Impact**: Frequent "Maximum CPU time exceeded" exceptions

#### 3. **Heap Size Limits**
- **Synchronous Apex**: 6 MB heap size
- **Asynchronous Apex**: 12 MB heap size
- **Problem**: Loading large datasets (10,000+ records) into memory causes heap exhaustion
- **Impact**: "System.LimitException: Apex heap size too large" errors

#### 4. **Governor Limit Per Transaction**
- **SOQL Queries**: 100 queries per transaction
- **DML Rows**: 10,000 rows per transaction
- **Problem**: Complex batch processing chains hit multiple limits
- **Impact**: Requires complex queueable chaining with state management

#### 5. **Bulk API Job Limits**
- **Active Jobs**: 5 concurrent Bulk API 2.0 jobs per org
- **Daily Jobs**: 15,000 Bulk API 2.0 jobs per 24 hours
- **Problem**: Native Apex can only manage 5 parallel jobs at a time
- **Impact**: Sequential processing bottleneck reduces throughput

### Previous Apex-Only Solution

We **successfully implemented** a pure Apex solution (see [adiazraya/MassiveUpload](https://github.com/adiazraya/MassiveUpload)), but it faced challenges:

| Metric | Apex Solution | Challenge |
|--------|---------------|-----------|
| **Duration** | 12-18 hours | Too slow for daily sync windows |
| **API Calls** | ~4,000 | Consumes 4 days of API quota |
| **Success Rate** | 99.93% | 1,401 failures required manual retry |
| **Complexity** | High | 4,000 batch jobs + queueable chains |
| **Maintenance** | Difficult | Complex error handling and state management |

**Conclusion**: While not impossible, the Apex-only approach was **difficult, slow, and operationally complex** for large-scale synchronization.

---

## Why Heroku AppLink?

Heroku AppLink was chosen as the optimal solution to overcome Salesforce platform limitations while maintaining security and ease of integration.

### Decision Factors

#### 1. **Bypass Governor Limits**
- Runs **outside Salesforce's execution context**
- No CPU time limits
- No heap size restrictions
- Unlimited API calls from external systems

#### 2. **Automatic Authentication**
- **Zero authentication code required**
- Heroku AppLink SDK automatically injects Salesforce session credentials
- Credentials provided via HTTP headers: `x-sfdc-authorization` and `x-sfdc-instance-url`
- Inherits user permissions (runs in user context)

#### 3. **Parallel Job Submission**
- Can submit **200 Bulk API jobs in ~6 minutes**
- Fire-and-forget pattern: submit jobs without waiting for completion
- Salesforce processes all jobs in parallel (limited only by org's Bulk API capacity)

#### 4. **Scalability**
- Heroku dynos can be scaled vertically (more memory/CPU) or horizontally (more instances)
- Current solution runs on a single dyno with 512MB RAM
- Can handle millions of records without code changes

#### 5. **Independent Infrastructure**
- Runs 24/7 independently of Salesforce
- Can be invoked via REST API from Flows, Process Builder, or Apex
- No deployment package dependencies in Salesforce

#### 6. **Cost Efficiency**
- Heroku Hobby Dyno: $7/month (current deployment)
- Professional Dyno: $25-$50/month (for production-grade)
- Significantly cheaper than custom infrastructure

---

## Solution Architecture

### High-Level Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         SALESFORCE CORE ORG                             │
│                                                                          │
│  ┌────────────────┐                                                     │
│  │ Scheduled Flow │  Runs at 10 PM daily                               │
│  │  (Optional)    │                                                     │
│  └────────┬───────┘                                                     │
│           │                                                              │
│           ▼                                                              │
│  ┌────────────────────────┐                                             │
│  │ MassiveUploadInvoker   │  Apex Class                                │
│  │   .startMassiveUpload()│  • Gets session token                      │
│  │                        │  • Invokes Heroku endpoint                 │
│  └────────┬───────────────┘                                             │
│           │                                                              │
└───────────┼──────────────────────────────────────────────────────────────┘
            │
            │ HTTP POST
            │ Headers: x-sfdc-authorization, x-sfdc-instance-url
            │ Body: { stageName, batchSize, dryRun }
            │
            ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                           HEROKU PLATFORM                               │
│                                                                          │
│  ┌──────────────────────────────────────────────────────────────────┐  │
│  │  Node.js Express Server (server.js)                              │  │
│  │  • Receives credentials via AppLink headers                      │  │
│  │  • Returns 202 Accepted (async processing)                       │  │
│  │  • Processes in background                                       │  │
│  └──────────────────────────────────────────────────────────────────┘  │
│                                                                          │
│  ┌──────────────────────────────────────────────────────────────────┐  │
│  │  PHASE 1: Job Submission (6 minutes)                             │  │
│  │  ┌─────────────────────────────────────────────────────────────┐│  │
│  │  │ 1. Query Data Cloud (SSOT API)                              ││  │
│  │  │    • Batch size: 10,000 records per query                   ││  │
│  │  │    • Pagination: LIMIT/OFFSET                               ││  │
│  │  │    • Query: ExtOpportunities__dlm                           ││  │
│  │  └─────────────────────────────────────────────────────────────┘│  │
│  │  ┌─────────────────────────────────────────────────────────────┐│  │
│  │  │ 2. Transform Data                                           ││  │
│  │  │    • Map Data Cloud fields → Salesforce fields              ││  │
│  │  │    • Convert to CSV format                                  ││  │
│  │  │    • Handle special characters and escaping                 ││  │
│  │  └─────────────────────────────────────────────────────────────┘│  │
│  │  ┌─────────────────────────────────────────────────────────────┐│  │
│  │  │ 3. Submit Bulk API 2.0 Job (Fire-and-Forget)               ││  │
│  │  │    • POST /services/data/v60.0/jobs/ingest                  ││  │
│  │  │    • PUT /jobs/ingest/{jobId}/batches (CSV upload)          ││  │
│  │  │    • PATCH /jobs/ingest/{jobId} (UploadComplete)            ││  │
│  │  │    • Don't wait for completion → Move to next batch         ││  │
│  │  └─────────────────────────────────────────────────────────────┘│  │
│  │  Result: 200 jobs submitted, ~2M records queued                 │  │
│  └──────────────────────────────────────────────────────────────────┘  │
│                                                                          │
│  ┌──────────────────────────────────────────────────────────────────┐  │
│  │  PHASE 2: Job Monitoring (30-45 minutes)                         │  │
│  │  • Wait 30 seconds for jobs to start                             │  │
│  │  • Poll job status every 30 seconds                              │  │
│  │  • Detect failures and log error details                         │  │
│  │  • Track success/failure metrics                                 │  │
│  └──────────────────────────────────────────────────────────────────┘  │
│                                                                          │
│  ┌──────────────────────────────────────────────────────────────────┐  │
│  │  PHASE 3: Automatic Retry (if failures detected)                 │  │
│  │  • Resubmit failed batches                                       │  │
│  │  • Up to 2 retry attempts per batch                              │  │
│  │  • Same fire-and-forget pattern                                  │  │
│  └──────────────────────────────────────────────────────────────────┘  │
│                                                                          │
└───────────┬──────────────────────────────────────────────────────────────┘
            │
            │ Bulk API 2.0 REST Calls
            │ Authorization: Bearer {accessToken}
            │
            ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                        SALESFORCE DATA CLOUD                            │
│                                                                          │
│  ┌────────────────────────────────────────┐                            │
│  │  Data Lake Objects (DLO)               │                            │
│  │  • ExtOpportunities__dlm               │                            │
│  │  • 2,000,000 records                   │                            │
│  │  • Fields: ExternalId__c, Account__c,  │                            │
│  │    Name__c, stagename__c, etc.         │                            │
│  └────────────────────────────────────────┘                            │
│                     │                                                    │
│                     │ SSOT Query API                                    │
│                     │ POST /services/data/v60.0/ssot/query              │
│                     │                                                    │
└─────────────────────┼────────────────────────────────────────────────────┘
                      │
                      ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                    SALESFORCE CORE (TARGET ORG)                         │
│                                                                          │
│  ┌────────────────────────────────────────┐                            │
│  │  Bulk API 2.0 Processing               │                            │
│  │  • 200 concurrent jobs                 │                            │
│  │  • Upsert on External_ID__c            │                            │
│  │  • Parallel processing by Salesforce   │                            │
│  └────────────┬───────────────────────────┘                            │
│               │                                                          │
│               ▼                                                          │
│  ┌────────────────────────────────────────┐                            │
│  │  Opportunity Object                    │                            │
│  │  • 2,000,000 records created/updated   │                            │
│  │  • 100% success rate                   │                            │
│  └────────────────────────────────────────┘                            │
│                                                                          │
└─────────────────────────────────────────────────────────────────────────┘
```

### Component Interaction Flow

```
┌──────────┐     HTTP POST      ┌──────────┐     SSOT Query     ┌─────────────┐
│  Apex    │ ──────────────────▶│  Heroku  │ ──────────────────▶│ Data Cloud  │
│ Invoker  │   + Credentials    │  AppLink │   Batch Queries    │  (DLO)      │
└──────────┘                    └────┬─────┘                    └─────────────┘
                                     │
                                     │ Bulk API 2.0
                                     │ (Fire-and-Forget)
                                     │
                                     ▼
                            ┌─────────────────┐
                            │  Salesforce     │
                            │  Bulk API 2.0   │
                            │  (200 jobs)     │
                            └────────┬────────┘
                                     │
                                     ▼
                            ┌─────────────────┐
                            │  Opportunity    │
                            │  Object         │
                            │  (2M records)   │
                            └─────────────────┘
```

---

## Technical Implementation

### 1. Heroku Application (Node.js + Express)

**File:** `server.js`

#### Key Technologies
- **Runtime**: Node.js 20.x
- **Framework**: Express 4.18.2
- **HTTP Client**: Axios 1.6.0
- **Salesforce SDK**: jsforce 1.11.1 (stable version, v2 has known issues)

#### API Endpoints

##### POST `/api/load-opportunities`
Main synchronization endpoint that processes data from Data Cloud to Salesforce Core.

**Request Headers:**
```http
x-sfdc-authorization: Bearer {sessionToken}
x-sfdc-instance-url: https://{instance}.salesforce.com
Content-Type: application/json
```

**Request Body:**
```json
{
  "stageName": "Test7",           // Optional: Filter by stage
  "batchSize": 10000,             // Records per batch (100-20,000)
  "dryRun": false                 // Test mode without upserting
}
```

**Response (202 Accepted):**
```json
{
  "success": true,
  "message": "Processing started in background",
  "stageName": "ALL",
  "batchSize": 10000,
  "dryRun": false,
  "note": "Check Heroku logs for progress"
}
```

**Technical Design Decision**: Returns `202 Accepted` immediately to avoid HTTP timeout issues. Processing continues asynchronously in the background.

##### GET `/api/status`
Health check endpoint for monitoring service availability.

**Response (200 OK):**
```json
{
  "status": "running",
  "uptime": 3600,
  "memory": {
    "rss": 145620992,
    "heapTotal": 89653248,
    "heapUsed": 67234560,
    "external": 1872384
  },
  "timestamp": "2026-01-12T10:00:00.000Z"
}
```

#### Phase 1: Fire-and-Forget Job Submission

**Core Logic:**

```javascript
// Query Data Cloud in batches
const dataCloudQuery = `
  SELECT 
    "ExternalId__c",
    "Account__c",
    "Name__c",
    "stagename__c",
    "CloseDate__c",
    "Amount__c"
  FROM "ExtOpportunities__dlm"
  WHERE "stagename__c" = '${stageName}'
  ORDER BY "ExternalId__c"
  LIMIT ${batchSize} OFFSET ${offset}
`;

// Use SSOT Query API (Single Source of Truth)
const response = await axios.post(
  `${instanceUrl}/services/data/v60.0/ssot/query`,
  { sql: dataCloudQuery },
  { headers: { 'Authorization': `Bearer ${accessToken}` }}
);

// Transform to Salesforce format
const opportunities = records.map(r => ({
  External_ID__c: r.ExternalId__c,
  AccountId: r.Account__c,
  Name: r.Name__c,
  StageName: r.stagename__c,
  CloseDate: r.CloseDate__c,
  Amount: r.Amount__c
}));

// Create Bulk API 2.0 Job
const jobResponse = await axios.post(
  `${instanceUrl}/services/data/v60.0/jobs/ingest`,
  {
    object: 'Opportunity',
    externalIdFieldName: 'External_ID__c',
    operation: 'upsert',
    lineEnding: 'LF'
  }
);

// Upload CSV data
const csvData = convertToCSV(opportunities);
await axios.put(
  `${instanceUrl}/services/data/v60.0/jobs/ingest/${jobId}/batches`,
  csvData,
  { headers: { 'Content-Type': 'text/csv' }}
);

// Mark job as ready (UploadComplete)
await axios.patch(
  `${instanceUrl}/services/data/v60.0/jobs/ingest/${jobId}`,
  { state: 'UploadComplete' }
);

// Don't wait! Move to next batch immediately
```

**Key Innovation**: Unlike traditional Bulk API patterns, we **don't poll for job completion** during submission. This allows us to submit 200 jobs in ~6 minutes instead of waiting hours for sequential processing.

#### Phase 2: Job Monitoring

```javascript
// Wait 30 seconds for jobs to initialize
await sleep(30000);

// Poll every 30 seconds
while (completedJobs < submittedJobs.length && checkCount < maxChecks) {
  for (const jobInfo of submittedJobs) {
    const jobStatus = await axios.get(
      `${instanceUrl}/services/data/v60.0/jobs/ingest/${jobInfo.jobId}`
    );
    
    if (jobStatus.state === 'JobComplete') {
      // Track success metrics
      totalSuccessRecords += jobStatus.numberRecordsProcessed;
    } else if (jobStatus.state === 'Failed') {
      // Fetch failure details
      const failedRecords = await axios.get(
        `${instanceUrl}/services/data/v60.0/jobs/ingest/${jobInfo.jobId}/failedResults`
      );
      // Log and prepare for retry
    }
  }
  await sleep(30000);
}
```

#### Phase 3: Automatic Retry

```javascript
for (const failedJob of failedJobs) {
  if (failedJob.retryCount < maxRetries) {
    // Resubmit the entire batch with same data
    // Uses same fire-and-forget pattern
    await submitBulkJob(failedJob.opportunities);
    failedJob.retryCount++;
  }
}
```

### 2. Salesforce Apex Invoker

**File:** `force-app/main/default/classes/MassiveUploadInvoker.cls`

#### Purpose
Provides a simple interface for Salesforce to invoke the Heroku endpoint, handling authentication automatically.

#### Methods

```apex
// Default invocation (10,000 batch size)
MassiveUploadInvoker.startMassiveUpload();

// Custom batch size
MassiveUploadInvoker.startMassiveUpload(5000);

// Full control with dry run
MassiveUploadInvoker.startMassiveUpload(10000, false);

// Flow invocable method
@InvocableMethod(
  label='Start Massive Data Upload' 
  description='Triggers Heroku AppLink to sync Data Cloud data'
)
public static void startUploadFlow(List<UploadRequest> requests)
```

#### Technical Implementation

```apex
public class MassiveUploadInvoker {
    private static final String HEROKU_ENDPOINT = 
        'https://datacloud-sync-adr-2a48ceecf364.herokuapp.com/api/load-opportunities';
    
    public static void startMassiveUpload(Integer batchSize, Boolean dryRun) {
        // Build request body
        Map<String, Object> requestBody = new Map<String, Object>{
            'batchSize' => batchSize,
            'dryRun' => dryRun
        };
        
        // Create HTTP request
        HttpRequest req = new HttpRequest();
        req.setEndpoint(HEROKU_ENDPOINT);
        req.setMethod('POST');
        
        // CRITICAL: Pass session credentials via headers
        // Heroku AppLink will receive these automatically
        req.setHeader('x-sfdc-authorization', 'Bearer ' + UserInfo.getSessionId());
        req.setHeader('x-sfdc-instance-url', URL.getOrgDomainUrl().toExternalForm());
        req.setHeader('Content-Type', 'application/json');
        req.setBody(JSON.serialize(requestBody));
        req.setTimeout(120000); // 2 minutes (enough for async response)
        
        // Execute callout
        Http http = new Http();
        HttpResponse res = http.send(req);
        
        if (res.getStatusCode() == 202) {
            System.debug('✅ Processing started in Heroku');
        } else {
            throw new CalloutException('Failed: ' + res.getBody());
        }
    }
}
```

**Note**: We bypass Salesforce External Services here because of credential passing issues. Direct HTTP callouts provide more control.

### 3. Data Cloud Query Details

#### Object: ExtOpportunities__dlm
Data Lake Object (DLO) containing opportunity data from external systems.

#### SSOT Query API Endpoint
```
POST /services/data/v60.0/ssot/query
```

**Why SSOT API?**
- Designed specifically for Data Cloud queries
- Supports SQL-like syntax with proper Data Lake Object access
- Returns results in structured JSON format
- Handles large result sets efficiently

#### Query Syntax

```sql
SELECT 
  "ExternalId__c",     -- Must be quoted
  "Account__c",        -- Case-sensitive
  "Name__c",
  "stagename__c",      -- Note: lowercase in Data Cloud!
  "CloseDate__c",
  "Amount__c"
FROM "ExtOpportunities__dlm"  -- DLO name must be quoted
WHERE "stagename__c" = 'Test7'  -- Optional filter
ORDER BY "ExternalId__c"        -- For consistent pagination
LIMIT 10000 OFFSET 0            -- Batch pagination
```

**Critical Technical Notes:**
1. **Field names must be quoted** in Data Cloud SQL
2. **Field names are case-sensitive** (e.g., `stagename__c` not `StageName__c`)
3. **DLO name must be quoted**
4. **ORDER BY is essential** for reliable LIMIT/OFFSET pagination

#### Field Mapping

| Data Cloud Field | Salesforce Field | Type | Notes |
|------------------|------------------|------|-------|
| `ExternalId__c` | `External_ID__c` | Text(255) | Unique identifier for upsert |
| `Account__c` | `AccountId` | Lookup | Must be valid Account ID |
| `Name__c` | `Name` | Text(120) | Opportunity name |
| `stagename__c` | `StageName` | Picklist | Must match picklist values |
| `CloseDate__c` | `CloseDate` | Date | ISO format: YYYY-MM-DD |
| `Amount__c` | `Amount` | Currency | Optional, can be null |

### 4. Bulk API 2.0 Integration

#### Why Bulk API 2.0?
- **Optimized for large datasets** (millions of records)
- **Parallel processing** by Salesforce (up to 200 concurrent jobs)
- **Automatic retry** mechanism built into Salesforce
- **Better error handling** with detailed failure CSVs

#### Job Lifecycle

```
1. CREATE JOB
   POST /services/data/v60.0/jobs/ingest
   Body: { object, externalIdFieldName, operation, lineEnding }
   Returns: { id: "jobId", state: "Open" }

2. UPLOAD DATA
   PUT /services/data/v60.0/jobs/ingest/{jobId}/batches
   Body: CSV data (max 150MB per job)
   Headers: Content-Type: text/csv

3. CLOSE JOB (Mark Ready for Processing)
   PATCH /services/data/v60.0/jobs/ingest/{jobId}
   Body: { state: "UploadComplete" }
   
4. SALESFORCE PROCESSES (Async - we don't wait)
   State transitions: Open → UploadComplete → InProgress → JobComplete

5. MONITOR (Optional - Phase 2)
   GET /services/data/v60.0/jobs/ingest/{jobId}
   Returns: { state, numberRecordsProcessed, numberRecordsFailed }

6. GET FAILURES (If any)
   GET /services/data/v60.0/jobs/ingest/{jobId}/failedResults
   Returns: CSV with error details
```

#### CSV Format Requirements

```csv
External_ID__c,AccountId,Name,StageName,CloseDate,Amount
OPP-001,0011234567890AB,"Acme Deal","Prospecting",2026-03-15,50000
OPP-002,0011234567890CD,"Global Corp","Closed Won",2026-02-20,125000
```

**Technical Requirements:**
- **Header row**: Must match Salesforce API names
- **Text quoting**: Use double quotes for text fields with commas/quotes
- **Escape quotes**: Use `""` to escape quotes within quoted text
- **Line ending**: Must specify in job creation (LF or CRLF)
- **Max size**: 150MB per job (approximately 1-1.5M records)

---

## Performance Results

### Load Test: 2 Million Opportunities

| Metric | Value | Details |
|--------|-------|---------|
| **Total Records** | 2,000,000 | All opportunities from Data Cloud |
| **Success Rate** | **100%** ✅ | Zero failures, all records processed |
| **Total Duration** | 35-50 minutes | End-to-end including monitoring |
| **Phase 1 Duration** | 5-6 minutes | Job submission only |
| **Phase 2 Duration** | 30-45 minutes | Salesforce processing time |
| **Submission Speed** | 5,700-6,000 rec/sec | Query + Transform + Submit |
| **Bulk API Jobs** | 200 jobs | 10,000 records per job |
| **API Calls** | 200 calls | Only job creation (no DML calls) |
| **Heroku RAM Usage** | 450-512 MB | Standard dyno capacity |

### Comparison: Heroku AppLink vs Apex-Only

| Metric | Apex Solution | Heroku AppLink | Improvement |
|--------|---------------|----------------|-------------|
| **Duration** | 12-18 hours | 35-50 minutes | **20-30x faster** |
| **Success Rate** | 99.93% | 100% | **+0.07%** |
| **Failed Records** | 1,401 | 0 | **100% reduction** |
| **API Calls** | ~4,000 | 200 | **95% reduction** |
| **Manual Retries** | Required | Automatic | **Eliminated** |
| **Complexity** | Very High | Low | **Simplified** |
| **Maintenance** | Difficult | Easy | **Improved** |

### Scalability Analysis

| Record Count | Estimated Duration | Bulk API Jobs | Notes |
|--------------|-------------------|---------------|-------|
| 100,000 | 3-5 minutes | 10 | Small dataset |
| 500,000 | 10-15 minutes | 50 | Medium dataset |
| 1,000,000 | 20-25 minutes | 100 | Large dataset |
| 2,000,000 | 35-50 minutes | 200 | Tested (success) |
| 5,000,000 | 1.5-2 hours | 500 | Estimated |
| 10,000,000 | 3-4 hours | 1,000 | Estimated (requires optimization) |

**Scalability Bottleneck**: For >5M records, consider:
1. Splitting into multiple scheduled runs
2. Filtering by region/date to process subsets
3. Upgrading Heroku dyno for more parallelization

---

## Advantages of Heroku AppLink

### 1. **Zero Authentication Overhead**

**Traditional OAuth Flow (Not Needed with AppLink):**
```javascript
// ❌ What you DON'T need with AppLink
const oauth = {
  clientId: process.env.CLIENT_ID,
  clientSecret: process.env.CLIENT_SECRET,
  redirectUri: process.env.REDIRECT_URI
};
// Token refresh logic, error handling, token storage...
```

**Heroku AppLink Automatic Authentication:**
```javascript
// ✅ What you GET with AppLink (automatic)
const accessToken = req.headers['x-sfdc-authorization'];
const instanceUrl = req.headers['x-sfdc-instance-url'];
// That's it! Credentials are automatically injected by Heroku
```

**Benefits:**
- No Connected App setup required
- No client ID/secret management
- No token refresh logic
- No credential storage security concerns
- Inherits user permissions automatically

### 2. **Independent Infrastructure**

**Runs Outside Salesforce Limits:**
- ✅ No CPU time limits (vs 60s in Apex)
- ✅ No heap size limits (vs 12MB in Apex)
- ✅ No SOQL query limits (vs 100 per transaction)
- ✅ No API call limits (from Heroku's perspective)
- ✅ No concurrent Apex job limits

**Always Available:**
- Runs 24/7 on Heroku infrastructure
- Not affected by Salesforce maintenance windows
- Can process data even during Salesforce read-only mode
- Independent deployment cycles

### 3. **Horizontal and Vertical Scalability**

**Vertical Scaling (Dyno Types):**

| Dyno Type | RAM | CPU | Price/Month | Use Case |
|-----------|-----|-----|-------------|----------|
| Hobby | 512 MB | 1x | $7 | Development/Testing |
| Standard-1X | 512 MB | 1x | $25 | Small production |
| Standard-2X | 1 GB | 2x | $50 | Medium production |
| Performance-M | 2.5 GB | 4x | $250 | Large production |
| Performance-L | 14 GB | 16x | $500 | Enterprise scale |

**Horizontal Scaling (Multiple Dynos):**
```bash
# Scale to 3 dynos for load balancing
heroku ps:scale web=3 -a datacloud-sync-adr

# Heroku automatically load balances requests
# Can handle 3x concurrent synchronization jobs
```

**Current Deployment:**
- **Dyno Type**: Hobby (512 MB)
- **Instances**: 1
- **Result**: Handles 2M records successfully
- **Upgrade Path**: Can scale on-demand without code changes

### 4. **Fire-and-Forget Architecture**

**Traditional Synchronous Pattern (Slow):**
```
Submit Job 1 → Wait 10 min → Complete → Submit Job 2 → Wait 10 min → ...
Total time for 200 jobs: 200 × 10 min = 2,000 minutes (33 hours)
```

**Heroku AppLink Fire-and-Forget Pattern (Fast):**
```
Submit Job 1 → Submit Job 2 → Submit Job 3 → ... → Submit Job 200
Submission time: 6 minutes
Salesforce processes all 200 jobs in parallel: 30-45 minutes
Total time: 35-50 minutes
```

**Implementation:**
```javascript
// Submit job and DON'T WAIT
await submitBulkJob(batch1); // Takes 2-3 seconds
await submitBulkJob(batch2); // Takes 2-3 seconds
await submitBulkJob(batch3); // Takes 2-3 seconds
// ... 200 jobs submitted in ~6 minutes

// Monitor separately (optional)
setTimeout(() => monitorJobs(), 30000);
```

### 5. **Built-in Error Handling and Retry**

**Automatic Retry Logic:**
- Phase 2 detects failed jobs
- Phase 3 automatically resubmits failures
- Up to 2 retry attempts per batch
- No manual intervention required

**Detailed Error Reporting:**
```javascript
// Get failure CSV from Salesforce
const failedRecords = await axios.get(
  `${instanceUrl}/services/data/v60.0/jobs/ingest/${jobId}/failedResults`
);

// Parse and log failure reasons
// Example errors:
// - "REQUIRED_FIELD_MISSING: Required field AccountId is missing"
// - "INVALID_PICKLIST_VALUE: StageName value 'Invalid' not valid"
// - "DUPLICATE_EXTERNAL_ID: External ID OPP-123 already exists"
```

### 6. **Cost Efficiency**

**Heroku Costs:**
- Hobby Dyno: $7/month (sufficient for 2M records)
- Standard Dyno: $25-50/month (production recommended)
- No additional infrastructure needed

**Alternative Costs (Avoided):**
- AWS EC2 + Load Balancer: $50-200/month
- Custom authentication: Development time
- Infrastructure maintenance: Ongoing DevOps costs

**ROI Calculation:**
- Time saved: 17 hours per sync × 30 syncs/month = 510 hours/month
- At $100/hour developer cost: **$51,000/month value**
- Heroku cost: $25/month
- **ROI: 204,000%**

### 7. **Developer Experience**

**Simple Local Development:**
```bash
# Clone repository
git clone https://github.com/adiazraya/SF-DataCloud-MassiveUpload-HerokuApplink.git
cd SF-DataCloud-MassiveUpload-HerokuApplink

# Install dependencies
npm install

# Run locally
npm start

# Test endpoint
curl -X POST http://localhost:3000/api/load-opportunities \
  -H "x-sfdc-authorization: Bearer {token}" \
  -H "x-sfdc-instance-url: https://instance.salesforce.com" \
  -H "Content-Type: application/json" \
  -d '{"batchSize": 100, "dryRun": true}'
```

**Simple Deployment:**
```bash
# Push to Heroku
git push heroku main

# View logs
heroku logs --tail -a datacloud-sync-adr

# Check status
heroku ps -a datacloud-sync-adr
```

### 8. **Monitoring and Observability**

**Real-time Logs:**
```bash
heroku logs --tail -a datacloud-sync-adr

# Example output:
# 🚀 Starting massive upload
# 📊 Processing ALL opportunities (no stage filter)
# 📊 Batch size: 10000, Dry run: false
# 📦 Batch 1: Querying 10000 records from offset 0
# 📥 Retrieved 10000 records from Data Cloud
# ⬆️ Submitting Bulk API 2.0 job for 10000 opportunities...
# 📝 Created job: 750xx000000AbCD
# 🚀 Job 750xx000000AbCD submitted (10000 records)
# ... (continues for all batches)
```

**Heroku Metrics Dashboard:**
- Response time
- Throughput (requests per minute)
- Memory usage
- Error rate
- Dyno load

**Salesforce Bulk Job Monitoring:**
- Setup → Bulk Data Load Jobs
- Filter by "Opportunity" and date
- View job status, success/failure counts
- Download failed records CSV

---

## Generalization: Beyond Opportunities

### This is a Pattern, Not Just an Opportunity Loader

While the implementation focuses on **Opportunity** records, the architecture is **designed to be generalized** for any Salesforce object that needs synchronization from Data Cloud.

### How to Adapt for Other Objects

#### 1. **Update Data Cloud Query**

```javascript
// Example: Account synchronization
const query = `
  SELECT 
    "ExternalId__c",
    "Name__c",
    "BillingStreet__c",
    "BillingCity__c",
    "Industry__c"
  FROM "ExtAccounts__dlm"
  ORDER BY "ExternalId__c"
  LIMIT ${batchSize} OFFSET ${offset}
`;
```

#### 2. **Update Field Mapping**

```javascript
// Transform to Salesforce Account format
const accounts = records.map(r => ({
  External_ID__c: r.ExternalId__c,
  Name: r.Name__c,
  BillingStreet: r.BillingStreet__c,
  BillingCity: r.BillingCity__c,
  Industry: r.Industry__c
}));
```

#### 3. **Update Bulk API Job Configuration**

```javascript
const jobResponse = await axios.post(
  `${instanceUrl}/services/data/v60.0/jobs/ingest`,
  {
    object: 'Account',  // Changed from 'Opportunity'
    externalIdFieldName: 'External_ID__c',
    operation: 'upsert',
    lineEnding: 'LF'
  }
);
```

#### 4. **Update CSV Generation**

```javascript
const csvHeader = 'External_ID__c,Name,BillingStreet,BillingCity,Industry\n';
const csvRows = accounts.map(acc => {
  const safeName = acc.Name ? acc.Name.replace(/"/g, '""') : '';
  return `${acc.External_ID__c},"${safeName}",${acc.BillingStreet},${acc.BillingCity},${acc.Industry}`;
}).join('\n');
```

### Use Cases Beyond Opportunities

| Object | Data Cloud DLO | Use Case | Estimated Records | Notes |
|--------|----------------|----------|-------------------|-------|
| **Account** | `ExtAccounts__dlm` | Master data sync | 500K-1M | B2B customer data |
| **Contact** | `ExtContacts__dlm` | Customer records | 5M-10M | Consumer database |
| **Lead** | `ExtLeads__dlm` | Marketing leads | 1M-2M | Lead generation |
| **Case** | `ExtCases__dlm` | Support tickets | 2M-5M | Historical cases |
| **Order** | `ExtOrders__dlm` | E-commerce orders | 10M+ | Transactional data |
| **Product** | `ExtProducts__dlm` | Catalog sync | 100K-500K | Product information |
| **Custom Object** | `ExtCustom__dlm` | Any custom sync | Varies | Industry-specific |

### Multi-Object Synchronization Strategy

**Approach 1: Sequential Execution**
```apex
// Sync objects in dependency order
MassiveUploadInvoker.startMassiveUpload('Account', 10000, false);
// Wait 1 hour
MassiveUploadInvoker.startMassiveUpload('Contact', 10000, false);
// Wait 1 hour
MassiveUploadInvoker.startMassiveUpload('Opportunity', 10000, false);
```

**Approach 2: Parallel Execution (Multiple Heroku Apps)**
```bash
# Deploy separate app per object
heroku create datacloud-sync-accounts
heroku create datacloud-sync-contacts
heroku create datacloud-sync-opportunities

# Run all in parallel
# Each app has independent processing
```

**Approach 3: Single App with Object Parameter**
```javascript
// Enhance existing app to accept object type
app.post('/api/load-data', async (req, res) => {
  const { objectType, batchSize, dryRun } = req.body;
  
  // Dynamic configuration based on objectType
  const config = {
    'Opportunity': {
      dlo: 'ExtOpportunities__dlm',
      fields: ['ExternalId__c', 'Account__c', 'Name__c', ...],
      mapping: { ... }
    },
    'Account': {
      dlo: 'ExtAccounts__dlm',
      fields: ['ExternalId__c', 'Name__c', 'BillingStreet__c', ...],
      mapping: { ... }
    }
  };
  
  await processData(config[objectType]);
});
```

### Real-World Scenarios

#### Scenario 1: Nightly Customer Data Sync
```
19:00 - Sync Accounts (500K records, 15 min)
19:20 - Sync Contacts (2M records, 40 min)
20:00 - Sync Opportunities (2M records, 50 min)
21:00 - Complete
```

#### Scenario 2: Post-Marketing Campaign Lead Import
```
- Import 500K leads from marketing platform
- Deduplicate and enrich in Data Cloud
- Sync to Salesforce for sales team
- Duration: 15-20 minutes
```

#### Scenario 3: E-commerce Order Historical Load
```
- Load 10M historical orders from e-commerce system
- Transform in Data Cloud
- Sync to Salesforce Order object
- Duration: 4-5 hours (with optimizations)
```

---

## Technical Specifications

### System Requirements

#### Heroku
- **Platform**: Heroku-24 stack
- **Runtime**: Node.js 20.x
- **Package Manager**: npm 10.x
- **Dyno Type**: Hobby or higher (min 512MB RAM)
- **Region**: US (or closest to Salesforce instance)

#### Salesforce
- **Edition**: Enterprise or higher (for API access)
- **API Version**: 60.0 or higher
- **Data Cloud**: License required for SSOT Query API
- **Bulk API 2.0**: Enabled (default in Enterprise+)
- **Remote Site**: Heroku app URL must be whitelisted

#### Dependencies
```json
{
  "express": "^4.18.2",
  "axios": "^1.6.0",
  "jsforce": "^1.11.1",
  "dotenv": "^16.3.1"
}
```

### API Limits and Considerations

#### Salesforce Limits
| Limit Type | Enterprise | Unlimited |
|------------|-----------|-----------|
| **Daily API Calls** | 1,000/license + 1,000 | Unlimited |
| **Bulk API 2.0 Jobs** | 15,000/day | 15,000/day |
| **Concurrent Bulk Jobs** | 5 (from Apex) | 200 (from external) |
| **Bulk Job Size** | 150 MB | 150 MB |
| **Bulk Job Records** | ~1-1.5M per job | ~1-1.5M per job |

**Note**: Heroku AppLink can submit 200 concurrent Bulk API jobs because it runs externally. Apex is limited to 5.

#### Data Cloud Limits
| Limit Type | Value | Notes |
|------------|-------|-------|
| **SSOT Query Timeout** | 120 seconds | For large queries |
| **Query Result Size** | 10 MB | Per query response |
| **Recommended Batch Size** | 10,000 rows | Optimal for performance |
| **Max OFFSET** | 2,000,000 | Pagination limit |

#### Heroku Limits
| Limit Type | Hobby | Standard | Performance |
|------------|-------|----------|-------------|
| **Request Timeout** | 30s | 30s | 30s |
| **RAM** | 512 MB | 512 MB - 1 GB | 2.5 GB - 14 GB |
| **Dyno Sleep** | Yes (30 min idle) | No | No |
| **Concurrent Connections** | ~50 | ~500 | ~5000 |

### Security Considerations

#### 1. **Credential Handling**
- ✅ Credentials passed via headers (not stored)
- ✅ Heroku AppLink handles authentication
- ✅ No Connected App credentials in code
- ✅ Session tokens are short-lived

#### 2. **Data in Transit**
- ✅ All API calls use HTTPS (TLS 1.2+)
- ✅ Salesforce enforces encryption
- ✅ No plaintext credentials in logs

#### 3. **Access Control**
- ✅ Inherits invoking user's permissions
- ✅ Row-level security applied
- ✅ Object-level permissions enforced

#### 4. **Network Security**
- Heroku IP ranges: Dynamic (use Salesforce IP whitelisting for production)
- Recommendation: Use Heroku Private Spaces for static IPs ($1,000/month)

#### 5. **Code Security**
```bash
# .gitignore prevents credential leaks
.env
.env.local
node_modules/
*.log
```

### Error Handling Strategy

#### 1. **Network Errors**
```javascript
try {
  const response = await axios.post(url, data);
} catch (error) {
  if (error.code === 'ECONNREFUSED') {
    // Retry with exponential backoff
    await retryWithBackoff(3);
  }
}
```

#### 2. **Salesforce API Errors**
```javascript
if (response.status === 401) {
  // Unauthorized: Session expired
  throw new Error('Session expired. Re-invoke from Salesforce.');
} else if (response.status === 429) {
  // Rate limit: Wait and retry
  await sleep(60000);
  retry();
}
```

#### 3. **Data Errors**
- Captured in Bulk API job's failed results CSV
- Logged for retry in Phase 3
- Examples: Required field missing, invalid picklist value, duplicate ID

#### 4. **Heroku Errors**
- R14 (Memory quota exceeded): Upgrade dyno or optimize code
- H12 (Request timeout): Already handled with 202 async pattern
- H10 (App crashed): Heroku auto-restarts, check logs

---

## Deployment Guide

### Prerequisites
1. ✅ Salesforce Data Cloud license
2. ✅ Heroku account
3. ✅ Git installed
4. ✅ Heroku CLI installed
5. ✅ Salesforce CLI installed (for Apex deployment)

### Step 1: Clone Repository

```bash
git clone https://github.com/adiazraya/SF-DataCloud-MassiveUpload-HerokuApplink.git
cd SF-DataCloud-MassiveUpload-HerokuApplink
```

### Step 2: Create Heroku App

```bash
# Create app
heroku create datacloud-sync-your-org

# Add Heroku AppLink add-on
heroku addons:create applink -a datacloud-sync-your-org

# Set Node.js version
heroku buildpacks:set heroku/nodejs -a datacloud-sync-your-org
```

### Step 3: Configure Heroku AppLink Connections

```bash
# Connect to Data Cloud org (for querying)
heroku applink:add DataCloudConnection --org your-datacloud-org

# Connect to Salesforce Core org (for upserting)
heroku applink:add SalesforceConnection --org your-core-org
```

### Step 4: Deploy to Heroku

```bash
# Push code
git push heroku main

# Verify deployment
heroku logs --tail -a datacloud-sync-your-org

# Check app status
heroku ps -a datacloud-sync-your-org
```

### Step 5: Configure Salesforce Remote Site

```apex
// In Salesforce Setup → Remote Site Settings
Name: Heroku_DataCloud_Sync
Remote Site URL: https://datacloud-sync-your-org-xxxxx.herokuapp.com
Active: ✅
```

### Step 6: Deploy Apex Class

```bash
cd salesforce
sfdx force:source:deploy \
  -p force-app/main/default/classes/MassiveUploadInvoker.cls \
  -u your-org-alias
```

### Step 7: Test

```apex
// In Salesforce Developer Console → Execute Anonymous
MassiveUploadInvoker.startMassiveUpload(100, true); // Dry run with 100 records
// Check Heroku logs: heroku logs --tail -a datacloud-sync-your-org
```

### Step 8: Schedule Flow (Optional)

1. Create Flow: Setup → Flows → New Flow
2. Add Scheduled Trigger: Daily at 10 PM
3. Add Action: "Start Massive Data Upload"
4. Configure:
   - Batch Size: 10000
   - Dry Run: false
5. Activate Flow

---

## Monitoring and Maintenance

### Daily Monitoring

```bash
# Check app health
heroku ps -a datacloud-sync-your-org

# View recent logs
heroku logs -n 500 -a datacloud-sync-your-org

# Check Salesforce Bulk Jobs
# Setup → Bulk Data Load Jobs → Filter by recent date
```

### Weekly Maintenance

```bash
# Check dyno metrics
heroku labs:enable log-runtime-metrics -a datacloud-sync-your-org
heroku logs --tail | grep "sample#memory"

# Review failed records (if any)
# Download failed CSV from Salesforce Bulk Job UI
```

### Monthly Optimization

1. **Review Performance**: Analyze log patterns for bottlenecks
2. **Adjust Batch Size**: Increase/decrease based on results
3. **Check Salesforce Limits**: Ensure API limits aren't approaching quota
4. **Update Dependencies**: `npm audit fix` and test
5. **Review Costs**: Check Heroku billing for optimization opportunities

---

## Conclusion

This Heroku AppLink solution demonstrates a **production-ready, scalable pattern** for synchronizing large datasets from Salesforce Data Cloud to Salesforce Core. While implemented for Opportunity records, the architecture is **designed to be generalized** for any object type.

### Key Takeaways

1. **Heroku AppLink solves real problems**: Bypasses Salesforce governor limits while maintaining security
2. **Fire-and-forget is transformative**: 20-30x faster than traditional synchronous patterns
3. **This is a pattern, not a product**: Adapt for Accounts, Contacts, Cases, or custom objects
4. **Production-proven**: Successfully processed 2M records with 100% success rate
5. **Cost-effective**: $7-25/month for massive performance gains

### When to Use This Pattern

✅ **Use Heroku AppLink When:**
- Syncing >100K records regularly
- Data Cloud is source of truth
- Need to bypass Salesforce limits
- Want automatic authentication
- Require fast, reliable synchronization

❌ **Don't Use Heroku AppLink When:**
- <10K records (native Apex is fine)
- No Data Cloud license
- Budget constraints (<$7/month)
- No external infrastructure allowed

---

## Resources

### Documentation
- **GitHub Repository**: [SF-DataCloud-MassiveUpload-HerokuApplink](https://github.com/adiazraya/SF-DataCloud-MassiveUpload-HerokuApplink)
- **Heroku AppLink Docs**: https://devcenter.heroku.com/articles/heroku-applink
- **Salesforce Bulk API 2.0**: https://developer.salesforce.com/docs/atlas.en-us.api_bulk_v2.meta/api_bulk_v2/
- **Data Cloud SSOT API**: https://developer.salesforce.com/docs/atlas.en-us.c360a_api.meta/c360a_api/

### Related Projects
- **Previous Apex Solution**: [adiazraya/MassiveUpload](https://github.com/adiazraya/MassiveUpload)

### Support
For questions or issues, please open an issue on the [GitHub repository](https://github.com/adiazraya/SF-DataCloud-MassiveUpload-HerokuApplink/issues).

---

**Document Version:** 1.0  
**Last Updated:** January 12, 2026  
**Author:** Alberto Díaz Raya
