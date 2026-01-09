/**
 * MASSIVE UPLOAD INVOKER
 * 
 * Apex class to invoke Heroku AppLink for massive data uploads
 * from Data Cloud to Salesforce Core.
 * 
 * Usage:
 *   MassiveUploadInvoker.startMassiveUpload('Test7');
 *   
 * Or from Flow:
 *   Use the invocable method with stage name parameter
 */
public class MassiveUploadInvoker {
    
    /**
     * Start massive upload for a specific stage
     * This method calls the Heroku AppLink external service
     */
    public static void startMassiveUpload(String stageName) {
        startMassiveUpload(stageName, 500, false);
    }
    
    /**
     * Start massive upload with custom batch size
     */
    public static void startMassiveUpload(String stageName, Integer batchSize) {
        startMassiveUpload(stageName, batchSize, false);
    }
    
    /**
     * Start massive upload with full control
     * 
     * @param stageName Stage name to filter (e.g., 'Test7')
     * @param batchSize Records per batch (default: 500)
     * @param dryRun If true, simulates without actual upsert
     */
    public static void startMassiveUpload(String stageName, Integer batchSize, Boolean dryRun) {
        // Build request payload
        Map<String, Object> requestBody = new Map<String, Object>{
            'stageName' => stageName,
            'batchSize' => batchSize,
            'dryRun' => dryRun
        };
        
        try {
            // Call external service (created by Heroku AppLink publish)
            // NOTE: Replace 'DataCloudSync' with your actual external service name
            // You'll get this name after running: heroku applink:publish
            
            // Option 1: Direct HTTP callout (manual approach)
            invokeViaHttpCallout(requestBody);
            
            // Option 2: Use External Service action (after publish)
            // ExternalService.DataCloudSync_loadOpportunities(requestBody);
            
            System.debug('✅ Massive upload started successfully for stage: ' + stageName);
            System.debug('📊 Batch size: ' + batchSize + ', Dry run: ' + dryRun);
            
        } catch (Exception e) {
            System.debug('❌ Failed to start massive upload: ' + e.getMessage());
            throw e;
        }
    }
    
    /**
     * Manual HTTP callout approach with session credentials
     * This passes Salesforce credentials to Heroku AppLink
     */
    private static void invokeViaHttpCallout(Map<String, Object> requestBody) {
        // Get current user's session ID and instance URL
        String sessionId = UserInfo.getSessionId();
        String instanceUrl = URL.getOrgDomainUrl().toExternalForm();
        
        HttpRequest req = new HttpRequest();
        // IMPORTANT: Replace with your actual Heroku app URL
        req.setEndpoint('https://datacloud-sync-adr-2a48ceecf364.herokuapp.com/api/load-opportunities');
        req.setMethod('POST');
        req.setHeader('Content-Type', 'application/json');
        
        // Pass Salesforce credentials via headers (AppLink convention)
        req.setHeader('x-sfdc-authorization', sessionId);
        req.setHeader('x-sfdc-instance-url', instanceUrl);
        req.setHeader('Authorization', 'Bearer ' + sessionId);
        
        req.setBody(JSON.serialize(requestBody));
        req.setTimeout(120000); // 2 minute timeout
        
        System.debug('🔐 Instance URL: ' + instanceUrl);
        System.debug('🔐 Session ID: ' + (sessionId != null ? 'Present' : 'Missing'));
        System.debug('📤 Request Body: ' + JSON.serialize(requestBody));
        
        Http http = new Http();
        HttpResponse res = http.send(req);
        
        System.debug('📥 Response Code: ' + res.getStatusCode());
        System.debug('📥 Response Body: ' + res.getBody());
        
        if (res.getStatusCode() >= 200 && res.getStatusCode() < 300) {
            System.debug('✅ Response: ' + res.getBody());
        } else {
            throw new CalloutException('HTTP ' + res.getStatusCode() + ': ' + res.getBody());
        }
    }
    
    /**
     * Invocable method for Flow
     * Use this from Salesforce Flow to trigger massive uploads
     */
    @InvocableMethod(
        label='Start Massive Data Upload' 
        description='Triggers Heroku AppLink to upload data from Data Cloud to Core'
    )
    public static void startUploadFlow(List<UploadRequest> requests) {
        for (UploadRequest req : requests) {
            Integer batchSize = req.batchSize != null ? req.batchSize : 500;
            Boolean dryRun = req.dryRun != null ? req.dryRun : false;
            
            startMassiveUpload(req.stageName, batchSize, dryRun);
        }
    }
    
    /**
     * Request wrapper for Invocable method
     */
    public class UploadRequest {
        @InvocableVariable(
            label='Stage Name' 
            description='Stage name to filter opportunities (e.g., Test7)' 
            required=true
        )
        public String stageName;
        
        @InvocableVariable(
            label='Batch Size' 
            description='Records per batch (default: 500)'
        )
        public Integer batchSize;
        
        @InvocableVariable(
            label='Dry Run' 
            description='If true, simulates without actual upsert'
        )
        public Boolean dryRun;
    }
    
    /**
     * Get status from Heroku AppLink service
     */
    public static Map<String, Object> getStatus() {
        HttpRequest req = new HttpRequest();
        req.setEndpoint('callout:DataCloudSyncNamedCredential/api/status');
        req.setMethod('GET');
        req.setTimeout(30000);
        
        Http http = new Http();
        HttpResponse res = http.send(req);
        
        if (res.getStatusCode() == 200) {
            return (Map<String, Object>) JSON.deserializeUntyped(res.getBody());
        }
        
        throw new CalloutException('Status check failed: ' + res.getStatusCode());
    }
}

