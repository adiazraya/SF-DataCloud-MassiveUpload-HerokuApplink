/**
 * MASSIVE UPLOAD INVOKER
 * 
 * Apex class to invoke Heroku AppLink for massive data uploads
 * from Data Cloud to Salesforce Core.
 * 
 * Usage:
 *   MassiveUploadInvoker.startMassiveUpload();
 *   MassiveUploadInvoker.startMassiveUpload(10000);  // Custom batch size
 *   MassiveUploadInvoker.startMassiveUpload(10000, true);  // Dry run
 *   
 * Or from Flow:
 *   Use the invocable method
 */
public class MassiveUploadInvoker {
    
    /**
     * Start massive upload with default settings
     * Processes ALL opportunities with batch size 10,000
     */
    public static void startMassiveUpload() {
        startMassiveUpload(10000, false);
    }
    
    /**
     * Start massive upload with custom batch size
     */
    public static void startMassiveUpload(Integer batchSize) {
        startMassiveUpload(batchSize, false);
    }
    
    /**
     * Start massive upload with full control
     * 
     * @param batchSize Records per batch (default: 10,000)
     * @param dryRun If true, simulates without actual upsert
     */
    public static void startMassiveUpload(Integer batchSize, Boolean dryRun) {
        // Build request payload (no stageName filter - process ALL)
        Map<String, Object> requestBody = new Map<String, Object>{
            'batchSize' => batchSize,
            'dryRun' => dryRun
        };
        
        try {
            // Direct HTTP callout with session credentials
            invokeViaHttpCallout(requestBody);
            
            System.debug('✅ Massive upload started successfully');
            System.debug('📊 Batch size: ' + batchSize + ', Dry run: ' + dryRun);
            
        } catch (Exception e) {
            System.debug('❌ Failed to start massive upload: ' + e.getMessage());
            throw e;
        }
    }
    
    /**
     * HTTP callout with Salesforce credentials
     * Passes session ID and instance URL to Heroku AppLink
     */
    private static void invokeViaHttpCallout(Map<String, Object> requestBody) {
        String sessionId = UserInfo.getSessionId();
        String instanceUrl = URL.getOrgDomainUrl().toExternalForm();
        
        HttpRequest req = new HttpRequest();
        req.setEndpoint('https://datacloud-sync-adr-2a48ceecf364.herokuapp.com/api/load-opportunities');
        req.setMethod('POST');
        req.setHeader('Content-Type', 'application/json');
        
        // Pass Salesforce credentials via headers
        req.setHeader('x-sfdc-authorization', sessionId);
        req.setHeader('x-sfdc-instance-url', instanceUrl);
        req.setHeader('Authorization', 'Bearer ' + sessionId);
        
        req.setBody(JSON.serialize(requestBody));
        req.setTimeout(120000); // 2 minute timeout
        
        System.debug('🔐 Instance URL: ' + instanceUrl);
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
        description='Triggers Heroku AppLink to upload ALL data from Data Cloud to Core'
    )
    public static void startUploadFlow(List<UploadRequest> requests) {
        for (UploadRequest req : requests) {
            Integer batchSize = req.batchSize != null ? req.batchSize : 10000;
            Boolean dryRun = req.dryRun != null ? req.dryRun : false;
            
            startMassiveUpload(batchSize, dryRun);
        }
    }
    
    /**
     * Request wrapper for Invocable method
     */
    public class UploadRequest {
        @InvocableVariable(
            label='Batch Size (Optional, default 10000)' 
            description='Records per batch (default: 10000)'
        )
        public Integer batchSize;
        
        @InvocableVariable(
            label='Dry Run (Optional, default false)' 
            description='If true, simulates without actual upsert'
        )
        public Boolean dryRun;
    }
}
