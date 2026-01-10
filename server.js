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
  const submittedJobs = []; // Track all submitted jobs for later monitoring
  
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
    
    console.log(`\n📤 PHASE 1: Submitting Bulk API jobs...\n`);
    
    // Process in batches
    while (totalProcessed < maxRecords) {
      batchCount++;
      
      // Query Data Cloud batch
      console.log(`📦 Batch ${batchCount}: Querying ${batchSize} records from offset ${offset}`);
      
      try {
        const dataCloudQuery = `${query} LIMIT ${batchSize} OFFSET ${offset}`;
        
        // Use SSOT Query API (Single Source of Truth) - the correct endpoint for Data Cloud
        const ssotApiUrl = `${instanceUrl}/services/data/v60.0/ssot/query`;
        
        const response = await axios.post(ssotApiUrl, {
          sql: dataCloudQuery
        }, {
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json'
          }
        });
        
        const records = response.data.data || [];
        
        if (!records || records.length === 0) {
          console.log('✅ No more records to process');
          break;
        }
        
        // Reset consecutive errors on successful query
        consecutiveErrors = 0;
        
        console.log(`📥 Retrieved ${records.length} records from Data Cloud`);
        
        // Transform Data Cloud results to Salesforce format
        const opportunities = records.map(r => ({
          External_ID__c: r.ExternalId__c,
          AccountId: r.Account__c,
          Name: r.Name__c,
          StageName: r.stagename__c,
          CloseDate: r.CloseDate__c,
          Amount: r.Amount__c
        }));
        
        if (!dryRun) {
          // Fire-and-forget Bulk API 2.0 job submission
          console.log(`⬆️  Submitting Bulk API 2.0 job for ${opportunities.length} opportunities...`);
          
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
              // Escape quotes in Name field
              const safeName = opp.Name ? opp.Name.replace(/"/g, '""') : '';
              return `${opp.External_ID__c},${opp.AccountId},"${safeName}",${opp.StageName},${opp.CloseDate},${opp.Amount || ''}`;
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
            
            console.log(`🚀 Job ${jobId} submitted (${opportunities.length} records)`);
            
            // Track job for later monitoring
            submittedJobs.push({
              jobId,
              batchNumber: batchCount,
              recordCount: opportunities.length,
              opportunities // Store for retry if needed
            });
            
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
          console.error(`🛑 Stopping: ${maxConsecutiveErrors} consecutive query failures.`);
          break;
        }
        
        totalFailed += batchSize;
        offset += batchSize;
        // Continue to next batch
      }
    }
    
    const submissionDuration = ((Date.now() - startTime) / 1000).toFixed(2);
    console.log(`\n✅ PHASE 1 Complete: ${submittedJobs.length} jobs submitted in ${submissionDuration}s`);
    
    // PHASE 2: Monitor jobs and retry failures
    if (!dryRun && submittedJobs.length > 0) {
      console.log(`\n🔍 PHASE 2: Monitoring job completion and checking for failures...\n`);
      await monitorAndRetryJobs(accessToken, instanceUrl, submittedJobs, startTime);
    }
    
    const totalDuration = ((Date.now() - startTime) / 1000).toFixed(2);
    const successRate = totalProcessed > 0 
      ? ((totalProcessed / (totalProcessed + totalFailed)) * 100).toFixed(2)
      : 0;
    
    console.log(`\n🎉 Massive upload complete!`);
    console.log(`📊 Total processed: ${totalProcessed}`);
    console.log(`❌ Total failed: ${totalFailed}`);
    console.log(`⭐ Success rate: ${successRate}%`);
    console.log(`⏱️  Total duration: ${totalDuration}s`);
    
  } catch (bgError) {
    console.error('💥 Background processing error:', bgError);
  }
}

// Monitor submitted jobs and retry failures
async function monitorAndRetryJobs(accessToken, instanceUrl, submittedJobs, startTime) {
  const maxRetries = 2;
  let totalSuccessRecords = 0;
  let totalFailedRecords = 0;
  const failedJobs = [];
  
  console.log(`⏳ Waiting 30 seconds for jobs to start processing...`);
  await sleep(30000);
  
  // Check job status periodically
  let completedJobs = 0;
  let checkCount = 0;
  const maxChecks = 60; // Check for up to 30 minutes (30s intervals)
  
  while (completedJobs < submittedJobs.length && checkCount < maxChecks) {
    checkCount++;
    console.log(`\n🔄 Check ${checkCount}: Monitoring ${submittedJobs.length} jobs...`);
    
    for (const jobInfo of submittedJobs) {
      if (jobInfo.completed) continue; // Skip already completed jobs
      
      try {
        // Get job status
        const jobStatusResponse = await axios.get(
          `${instanceUrl}/services/data/v60.0/jobs/ingest/${jobInfo.jobId}`,
          {
            headers: {
              'Authorization': `Bearer ${accessToken}`,
              'Content-Type': 'application/json'
            }
          }
        );
        
        const jobStatus = jobStatusResponse.data;
        
        if (jobStatus.state === 'JobComplete' || jobStatus.state === 'Failed' || jobStatus.state === 'Aborted') {
          jobInfo.completed = true;
          completedJobs++;
          
          const successCount = jobStatus.numberRecordsProcessed || 0;
          const failureCount = jobStatus.numberRecordsFailed || 0;
          
          totalSuccessRecords += successCount;
          totalFailedRecords += failureCount;
          
          if (failureCount > 0) {
            console.log(`⚠️  Job ${jobInfo.jobId} (Batch ${jobInfo.batchNumber}): ${successCount} success, ${failureCount} failed`);
            
            // Get failure details
            const failedRecordsResponse = await axios.get(
              `${instanceUrl}/services/data/v60.0/jobs/ingest/${jobInfo.jobId}/failedResults`,
              {
                headers: {
                  'Authorization': `Bearer ${accessToken}`,
                  'Accept': 'text/csv'
                }
              }
            );
            
            // Parse CSV to get failure reasons
            const failedCsv = failedRecordsResponse.data;
            const failureLines = failedCsv.split('\n').slice(1, 6); // Get first 5 failures as examples
            console.log(`   Sample failure reasons:`);
            failureLines.forEach((line, idx) => {
              if (line.trim()) {
                const parts = line.split(',');
                const errorMsg = parts[parts.length - 1] || 'Unknown error';
                console.log(`   ${idx + 1}. ${errorMsg.substring(0, 100)}`);
              }
            });
            
            // Store for retry
            failedJobs.push({
              ...jobInfo,
              failureCount,
              retryCount: 0
            });
          } else {
            console.log(`✅ Job ${jobInfo.jobId} (Batch ${jobInfo.batchNumber}): ${successCount} success`);
          }
        }
      } catch (statusError) {
        console.error(`❌ Error checking job ${jobInfo.jobId}:`, statusError.message);
      }
    }
    
    console.log(`📊 Status: ${completedJobs}/${submittedJobs.length} jobs completed, ${totalSuccessRecords} success, ${totalFailedRecords} failed`);
    
    if (completedJobs < submittedJobs.length) {
      await sleep(30000); // Wait 30 seconds before next check
    }
  }
  
  // PHASE 3: Retry failed records
  if (failedJobs.length > 0) {
    console.log(`\n🔄 PHASE 3: Retrying ${failedJobs.length} jobs with failures...\n`);
    
    for (const failedJob of failedJobs) {
      if (failedJob.retryCount >= maxRetries) {
        console.log(`⚠️  Skipping retry for Batch ${failedJob.batchNumber} (max retries reached)`);
        continue;
      }
      
      console.log(`🔄 Retry ${failedJob.retryCount + 1}/${maxRetries} for Batch ${failedJob.batchNumber}...`);
      
      try {
        // Resubmit the entire batch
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
        
        const retryJobId = jobResponse.data.id;
        
        // Convert opportunities to CSV
        const csvHeader = 'External_ID__c,AccountId,Name,StageName,CloseDate,Amount\n';
        const csvRows = failedJob.opportunities.map(opp => {
          const safeName = opp.Name ? opp.Name.replace(/"/g, '""') : '';
          return `${opp.External_ID__c},${opp.AccountId},"${safeName}",${opp.StageName},${opp.CloseDate},${opp.Amount || ''}`;
        }).join('\n');
        const csvData = csvHeader + csvRows;
        
        await axios.put(
          `${instanceUrl}/services/data/v60.0/jobs/ingest/${retryJobId}/batches`,
          csvData,
          {
            headers: {
              'Authorization': `Bearer ${accessToken}`,
              'Content-Type': 'text/csv'
            }
          }
        );
        
        await axios.patch(
          `${instanceUrl}/services/data/v60.0/jobs/ingest/${retryJobId}`,
          { state: 'UploadComplete' },
          {
            headers: {
              'Authorization': `Bearer ${accessToken}`,
              'Content-Type': 'application/json'
            }
          }
        );
        
        console.log(`✅ Retry job ${retryJobId} submitted for Batch ${failedJob.batchNumber}`);
        failedJob.retryCount++;
        
      } catch (retryError) {
        console.error(`❌ Retry failed for Batch ${failedJob.batchNumber}:`, retryError.message);
      }
    }
    
    console.log(`\n✅ Retry phase complete. Check Salesforce Bulk Data Load Jobs for final results.`);
  }
  
  const monitoringDuration = ((Date.now() - startTime) / 1000 / 60).toFixed(1);
  console.log(`\n⏱️  Total monitoring duration: ${monitoringDuration} minutes`);
}

// Helper function to sleep
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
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
