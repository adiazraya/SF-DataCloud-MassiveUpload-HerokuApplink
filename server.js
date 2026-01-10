const express = require('express');
const jsforce = require('jsforce');
const axios = require('axios');

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;

// AppLink will provide these environment variables
const SALESFORCE_ACCESS_TOKEN = process.env.SALESFORCE_ACCESS_TOKEN;
const SALESFORCE_INSTANCE_URL = process.env.SALESFORCE_INSTANCE_URL;

// Health check endpoint
app.get('/', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'DataCloud AppLink Sync',
    version: '1.0.0',
    endpoints: {
      loadOpportunities: 'POST /api/load-opportunities',
      getStatus: 'GET /api/status'
    }
  });
});

// Main endpoint: Load opportunities from Data Cloud to Salesforce Core
app.post('/api/load-opportunities', async (req, res) => {
  const startTime = Date.now();
  
  try {
    const { stageName, batchSize = 10000, dryRun = false } = req.body;
    
    console.log(`🚀 Starting massive upload`);
    if (stageName) {
      console.log(`📊 Filtering by stage: ${stageName}`);
    } else {
      console.log(`📊 Processing ALL opportunities (no stage filter)`);
    }
    console.log(`📊 Batch size: ${batchSize}, Dry run: ${dryRun}`);
    
    // Get credentials from AppLink headers or environment variables
    const accessToken = req.headers['x-sfdc-authorization'] || 
                       req.headers['authorization']?.replace('Bearer ', '') ||
                       SALESFORCE_ACCESS_TOKEN;
    const instanceUrl = req.headers['x-sfdc-instance-url'] || 
                       SALESFORCE_INSTANCE_URL;
    
    console.log(`🔐 Instance URL: ${instanceUrl ? 'Found' : 'Missing'}`);
    console.log(`🔐 Access Token: ${accessToken ? 'Found' : 'Missing'}`);
    
    if (!accessToken || !instanceUrl) {
      return res.status(401).json({
        success: false,
        error: 'Missing Salesforce credentials. Ensure AppLink is configured correctly.'
      });
    }
    
    // For large datasets, return immediately and process in background
    // Send 202 Accepted - Processing started
    res.status(202).json({
      success: true,
      message: 'Processing started in background',
      stageName: stageName || 'ALL',
      batchSize,
      dryRun,
      note: 'Check Heroku logs for progress: heroku logs --tail -a datacloud-sync-adr'
    });
    
    // Continue processing in background after response is sent
    processDataInBackground(accessToken, instanceUrl, stageName, batchSize, dryRun, startTime);
    
  } catch (error) {
    console.error('💥 Fatal error:', error);
    res.status(500).json({
      success: false,
      error: error.message,
      stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
});

// Background processing function
async function processDataInBackground(accessToken, instanceUrl, stageName, batchSize, dryRun, startTime) {
  try {
    // Initialize Salesforce connection (using AppLink-provided credentials)
    const conn = new jsforce.Connection({
      instanceUrl: instanceUrl,
      accessToken: accessToken
    });
    
    // Build Data Cloud query - stageName is optional filter
    // Note: Field names must be quoted and use exact casing from Data Cloud
    let query = `
      SELECT 
        "ExternalId__c",
        "Account__c",
        "Name__c",
        "stagename__c",
        "CloseDate__c",
        "Amount__c"
      FROM "ExtOpportunities__dlm"
    `;
    
    // Add WHERE clause only if stageName is provided
    if (stageName) {
      query += `WHERE "stagename__c" = '${stageName}'\n`;
    }
    
    query += `ORDER BY "ExternalId__c"`;
    
    let totalProcessed = 0;
    let totalFailed = 0;
    let batchCount = 0;
    let offset = 0;
    let consecutiveErrors = 0;
    const maxRecords = 2000000; // Safety limit
    const maxConsecutiveErrors = 3; // Stop after 3 consecutive query failures
    
    // Process in batches
    while (totalProcessed < maxRecords) {
      batchCount++;
      
      // Query Data Cloud batch
      console.log(`📦 Batch ${batchCount}: Querying ${batchSize} records from offset ${offset}`);
      
      try {
        const dataCloudQuery = `${query} LIMIT ${batchSize} OFFSET ${offset}`;
        
        // Use SSOT Query API (Single Source of Truth) - the correct endpoint for Data Cloud
        // Documentation: /services/data/vXX.0/ssot/query
        const ssotApiUrl = `${instanceUrl}/services/data/v60.0/ssot/query`;
        
        console.log(`🔍 Query: ${dataCloudQuery.substring(0, 200)}...`);
        
        const response = await axios.post(ssotApiUrl, {
          sql: dataCloudQuery
        }, {
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json'
          }
        });
        
        console.log(`📋 Response status: ${response.status}`);
        console.log(`📋 Response keys: ${Object.keys(response.data).join(', ')}`);
        console.log(`📋 Full response: ${JSON.stringify(response.data).substring(0, 500)}`);
        
        // SSOT API returns: { data: [{obj1}, {obj2}, ...], rowCount: 100, ... }
        // NOT rowData, and NOT arrays - it returns objects!
        const records = response.data.data || [];
        
        if (!records || records.length === 0) {
          console.log('✅ No more records to process');
          break;
        }
        
        // Reset consecutive errors on successful query
        consecutiveErrors = 0;
        
        console.log(`📥 Retrieved ${records.length} records from Data Cloud`);
        
        // Transform Data Cloud results to Salesforce format
        // SSOT API returns objects with field names, not arrays
        const opportunities = records.map(r => ({
          External_ID__c: r.ExternalId__c,
          AccountId: r.Account__c,
          Name: r.Name__c,
          StageName: r.stagename__c,  // Note: lowercase in DC
          CloseDate: r.CloseDate__c,
          Amount: r.Amount__c
        }));
        
        if (!dryRun) {
          // Fire-and-forget Bulk API 2.0 job submission
          console.log(`⬆️  Submitting Bulk API 2.0 job for ${opportunities.length} opportunities (fire-and-forget)...`);
          
          try {
            // Create Bulk API 2.0 job
            const jobResponse = await axios.post(
              `${instanceUrl}/services/data/v60.0/jobs/ingest`,
              {
                object: 'Opportunity',
                externalIdFieldName: 'External_ID__c',
                operation: 'upsert',
                lineEnding: 'LF'
              },
              {
                headers: {
                  'Authorization': `Bearer ${accessToken}`,
                  'Content-Type': 'application/json'
                }
              }
            );
            
            const jobId = jobResponse.data.id;
            console.log(`📝 Created job: ${jobId}`);
            
            // Convert opportunities to CSV
            const csvHeader = 'External_ID__c,AccountId,Name,StageName,CloseDate,Amount\n';
            const csvRows = opportunities.map(opp => {
              return `${opp.External_ID__c},${opp.AccountId},"${opp.Name.replace(/"/g, '""')}",${opp.StageName},${opp.CloseDate},${opp.Amount}`;
            }).join('\n');
            const csvData = csvHeader + csvRows;
            
            // Upload CSV data
            await axios.put(
              `${instanceUrl}/services/data/v60.0/jobs/ingest/${jobId}/batches`,
              csvData,
              {
                headers: {
                  'Authorization': `Bearer ${accessToken}`,
                  'Content-Type': 'text/csv'
                }
              }
            );
            
            // Close job (mark as ready for processing)
            await axios.patch(
              `${instanceUrl}/services/data/v60.0/jobs/ingest/${jobId}`,
              { state: 'UploadComplete' },
              {
                headers: {
                  'Authorization': `Bearer ${accessToken}`,
                  'Content-Type': 'application/json'
                }
              }
            );
            
            console.log(`🚀 Job ${jobId} submitted successfully (${opportunities.length} records)`);
            totalProcessed += records.length;
            
            // Don't wait for job completion - move to next batch immediately!
            
          } catch (upsertError) {
            console.error(`❌ Batch ${batchCount} job submission failed:`, upsertError.message);
            if (upsertError.response) {
              console.error(`   Response: ${JSON.stringify(upsertError.response.data)}`);
            }
            totalFailed += records.length;
            
            // Continue processing other batches despite this failure
          }
        } else {
          totalProcessed += records.length;
          console.log(`🔍 Dry run: Would upsert ${records.length} records`);
        }
        
        offset += batchSize;
        
        // Progress update every 25 batches
        if (batchCount % 25 === 0) {
          const elapsed = ((Date.now() - startTime) / 1000).toFixed(0);
          const rate = (totalProcessed / elapsed).toFixed(0);
          console.log(`📊 Progress: ${batchCount} jobs submitted, ${totalProcessed} records queued, ${totalFailed} failed, ${rate} rec/sec`);
        }
        
      } catch (queryError) {
        console.error(`❌ Batch ${batchCount} query failed:`, queryError.message);
        consecutiveErrors++;
        
        if (consecutiveErrors >= maxConsecutiveErrors) {
          console.error(`🛑 Stopping: ${maxConsecutiveErrors} consecutive query failures. Likely reached end of data or query limit.`);
          break;
        }
        
        totalFailed += batchSize;
        offset += batchSize;
        // Continue to next batch
      }
    }
    
    const duration = ((Date.now() - startTime) / 1000).toFixed(2);
    const successRate = totalProcessed > 0 
      ? ((totalProcessed / (totalProcessed + totalFailed)) * 100).toFixed(2)
      : 0;
    
    console.log(`🎉 Massive upload complete!`);
    console.log(`📊 Total processed: ${totalProcessed}`);
    console.log(`❌ Total failed: ${totalFailed}`);
    console.log(`⭐ Success rate: ${successRate}%`);
    console.log(`⏱️  Duration: ${duration}s`);
    
  } catch (bgError) {
    console.error('💥 Background processing error:', bgError);
  }
}


// Status endpoint
app.get('/api/status', (req, res) => {
  res.json({
    status: 'running',
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    timestamp: new Date().toISOString()
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 DataCloud AppLink Sync running on port ${PORT}`);
  console.log(`📡 Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`✅ Ready to process data!`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('🛑 SIGTERM received, shutting down gracefully...');
  process.exit(0);
});

